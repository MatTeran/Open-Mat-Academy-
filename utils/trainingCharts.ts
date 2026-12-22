import {
  getTechniqueCategory,
  getTechniqueLabel,
  resolveIntensityScore,
} from '../lib/data/workoutOptions';
import type {
  PartnerLink,
  TechniqueCategory,
  TechniqueId,
  TechniqueOutcome,
  Workout,
} from '../types/workout';
import type { WorkoutMetricFilter } from '../types/workoutMetrics';
import { getWeekStart } from './workoutMetrics';

/**
 * Chart data for Training Insights. Built only from the member's own logs
 * on this device; nothing here reads anyone else's data.
 */

export const CHART_WEEKS = 8;

export interface WeekBucket {
  start: Date;
  end: Date;
  /** Short axis label, e.g. "Nov 3". */
  label: string;
  isCurrent: boolean;
}

export function buildWeekBuckets(now = new Date(), count = CHART_WEEKS): WeekBucket[] {
  const currentStart = getWeekStart(now);
  const buckets: WeekBucket[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = new Date(currentStart);
    start.setDate(currentStart.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    buckets.push({
      start,
      end,
      label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      isCurrent: i === 0,
    });
  }
  return buckets;
}

function weekIndex(buckets: WeekBucket[], iso: string): number {
  const ms = new Date(iso).getTime();
  return buckets.findIndex(
    (bucket) => ms >= bucket.start.getTime() && ms < bucket.end.getTime(),
  );
}

function matchesGi(workout: Workout, filter: WorkoutMetricFilter): boolean {
  return filter === 'all' || workout.giType === filter;
}

function average(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

export type Trend = 'up' | 'flat' | 'down';

/** Compare the last 4 weeks with the 4 before. */
export function trendOf(weekly: number[]): Trend {
  const half = Math.floor(weekly.length / 2);
  const before = weekly.slice(0, half).reduce((s, v) => s + v, 0);
  const recent = weekly.slice(half).reduce((s, v) => s + v, 0);
  if (recent > before) {
    return 'up';
  }
  if (recent < before) {
    return 'down';
  }
  return 'flat';
}

export function trendSymbol(trend: Trend): string {
  return trend === 'up' ? '▲' : trend === 'down' ? '▼' : '–';
}

export function trendWords(trend: Trend): string {
  return trend === 'up'
    ? 'more than the 4 weeks before'
    : trend === 'down'
      ? 'less than the 4 weeks before'
      : 'about the same as the 4 weeks before';
}

// ---------------------------------------------------------------------------
// Training partners
// ---------------------------------------------------------------------------

export function partnerKeyOf(name: string): string {
  return name.trim().toLowerCase();
}

function linkFor(workout: Workout, name: string): PartnerLink | undefined {
  const key = partnerKeyOf(name);
  return workout.partnerLinks?.find((link) => partnerKeyOf(link.name) === key);
}

export interface PartnerChartRow {
  key: string;
  name: string;
  link: PartnerLink | null;
  rounds: number;
  sessions: number;
}

export interface PartnerChartsData {
  weeks: Array<{ label: string; rounds: number; isCurrent: boolean }>;
  partners: PartnerChartRow[];
  totalRounds: number;
  currentWeekRounds: number;
  accessibilitySummary: string;
}

/** Rounds with partners per week (last 8 weeks) and rounds per partner. */
export function buildPartnerCharts(
  workouts: Workout[],
  filter: WorkoutMetricFilter,
  now = new Date(),
): PartnerChartsData {
  const buckets = buildWeekBuckets(now);
  const weekly = buckets.map(() => 0);
  const byPartner = new Map<string, PartnerChartRow>();

  for (const workout of workouts) {
    if (!matchesGi(workout, filter) || workout.partners.length === 0) {
      continue;
    }
    const index = weekIndex(buckets, workout.date);
    if (index < 0) {
      continue;
    }
    weekly[index] += workout.rounds;
    for (const partner of workout.partners) {
      const key = partnerKeyOf(partner);
      if (!key) {
        continue;
      }
      let row = byPartner.get(key);
      if (!row) {
        row = { key, name: partner.trim(), link: null, rounds: 0, sessions: 0 };
        byPartner.set(key, row);
      }
      row.rounds += workout.rounds;
      row.sessions += 1;
      row.link = row.link ?? linkFor(workout, partner) ?? null;
    }
  }

  const partners = Array.from(byPartner.values()).sort(
    (a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name),
  );
  const totalRounds = weekly.reduce((s, v) => s + v, 0);
  const currentWeekRounds = weekly[weekly.length - 1] ?? 0;

  return {
    weeks: buckets.map((bucket, i) => ({
      label: bucket.label,
      rounds: weekly[i],
      isCurrent: bucket.isCurrent,
    })),
    partners,
    totalRounds,
    currentWeekRounds,
    accessibilitySummary:
      totalRounds > 0
        ? `${totalRounds} rounds with partners in the last 8 weeks, ${currentWeekRounds} this week.`
        : 'No rounds with partners in the last 8 weeks.',
  };
}

export interface PartnerDetail {
  key: string;
  name: string;
  link: PartnerLink | null;
  rounds: number;
  sessions: number;
  averageIntensity: number | null;
  /** Rounds together per week, oldest → newest (8 weeks). */
  weekly: number[];
  weekLabels: string[];
  mostLoggedTechniqueLabel: string | null;
  lastRolledIso: string | null;
  lastRolledClass: string | null;
}

/** Everything you logged with one partner (all of your logs). */
export function buildPartnerDetail(
  workouts: Workout[],
  name: string,
  now = new Date(),
): PartnerDetail {
  const key = partnerKeyOf(name);
  const buckets = buildWeekBuckets(now);
  const weekly = buckets.map(() => 0);
  const scores: number[] = [];
  const techniques = new Map<TechniqueId, number>();
  let rounds = 0;
  let sessions = 0;
  let link: PartnerLink | null = null;
  let lastMs = -Infinity;
  let lastRolledIso: string | null = null;
  let lastRolledClass: string | null = null;
  let displayName = name.trim();

  for (const workout of workouts) {
    const match = workout.partners.find((p) => partnerKeyOf(p) === key);
    if (!match) {
      continue;
    }
    rounds += workout.rounds;
    sessions += 1;
    const score = resolveIntensityScore(workout);
    if (score != null) {
      scores.push(score);
    }
    for (const technique of workout.techniques) {
      techniques.set(technique, (techniques.get(technique) ?? 0) + 1);
    }
    const index = weekIndex(buckets, workout.date);
    if (index >= 0) {
      weekly[index] += workout.rounds;
    }
    const ms = new Date(workout.date).getTime();
    if (ms > lastMs) {
      lastMs = ms;
      lastRolledIso = workout.date;
      lastRolledClass = workout.className || null;
      displayName = match.trim();
      link = linkFor(workout, match) ?? link;
    } else if (!link) {
      link = linkFor(workout, match) ?? null;
    }
  }

  let bestTechnique: TechniqueId | null = null;
  let bestCount = 0;
  for (const [id, count] of techniques) {
    if (count > bestCount) {
      bestTechnique = id;
      bestCount = count;
    }
  }

  return {
    key,
    name: displayName,
    link,
    rounds,
    sessions,
    averageIntensity: average(scores),
    weekly,
    weekLabels: buckets.map((b) => b.label),
    mostLoggedTechniqueLabel: bestTechnique ? getTechniqueLabel(bestTechnique) : null,
    lastRolledIso,
    lastRolledClass,
  };
}

// ---------------------------------------------------------------------------
// Your Game
// ---------------------------------------------------------------------------

export const GAME_CATEGORIES: Array<{ category: TechniqueCategory; label: string; singular: string }> = [
  { category: 'submission', label: 'Submissions', singular: 'submission' },
  { category: 'sweep', label: 'Sweeps', singular: 'sweep' },
  { category: 'guard_pass', label: 'Guard passing', singular: 'guard pass' },
  { category: 'takedown', label: 'Takedowns', singular: 'takedown' },
  { category: 'escape', label: 'Escapes', singular: 'escape' },
  { category: 'position', label: 'Positions', singular: 'position' },
];

export interface CategoryShare {
  category: TechniqueCategory;
  label: string;
  count: number;
  percent: number;
}

export interface TechniqueTrendRow {
  id: TechniqueId;
  label: string;
  category: TechniqueCategory;
  count: number;
  weekly: number[];
  trend: Trend;
}

export interface GameChartsData {
  mix: CategoryShare[];
  totalTechniques: number;
  blindSpot: { label: string; percent: number; tip: string } | null;
  gi: { giSessions: number; noGiSessions: number };
  techniques: TechniqueTrendRow[];
  accessibilitySummary: string;
}

/** Minimum logged techniques before we suggest a blind spot. */
const BLIND_SPOT_MIN = 6;

export function buildGameCharts(
  workouts: Workout[],
  filter: WorkoutMetricFilter,
  now = new Date(),
): GameChartsData {
  const buckets = buildWeekBuckets(now);
  const perCategory = new Map<TechniqueCategory, number>();
  const perTechnique = new Map<TechniqueId, number[]>();
  let giSessions = 0;
  let noGiSessions = 0;
  let total = 0;

  for (const workout of workouts) {
    if (!matchesGi(workout, filter)) {
      continue;
    }
    const index = weekIndex(buckets, workout.date);
    if (index < 0) {
      continue;
    }
    if (workout.giType === 'gi') {
      giSessions += 1;
    } else {
      noGiSessions += 1;
    }
    for (const technique of workout.techniques) {
      const category = getTechniqueCategory(technique) ?? 'other';
      perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
      let weekly = perTechnique.get(technique);
      if (!weekly) {
        weekly = buckets.map(() => 0);
        perTechnique.set(technique, weekly);
      }
      weekly[index] += 1;
      total += 1;
    }
  }

  const mix: CategoryShare[] = GAME_CATEGORIES.map(({ category, label }) => {
    const count = perCategory.get(category) ?? 0;
    return {
      category,
      label,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    };
  });
  const otherCount = perCategory.get('other') ?? 0;
  if (otherCount > 0) {
    mix.push({
      category: 'other',
      label: 'Other',
      count: otherCount,
      percent: Math.round((otherCount / total) * 100),
    });
  }

  let blindSpot: GameChartsData['blindSpot'] = null;
  if (total >= BLIND_SPOT_MIN) {
    const lowest = GAME_CATEGORIES.map((item) => ({
      ...item,
      count: perCategory.get(item.category) ?? 0,
    })).sort((a, b) => a.count - b.count)[0];
    if (lowest) {
      const percent = Math.round((lowest.count / total) * 100);
      blindSpot = {
        label: lowest.label,
        percent,
        tip:
          lowest.count === 0
            ? `You haven't logged any ${lowest.label.toLowerCase()} in 8 weeks. Try adding one ${lowest.singular} to your next class or open mat.`
            : `Only ${percent}% of your logged techniques are ${lowest.label.toLowerCase()}. Try drilling one ${lowest.singular} this week.`,
      };
    }
  }

  const techniques: TechniqueTrendRow[] = Array.from(perTechnique.entries())
    .map(([id, weekly]) => ({
      id,
      label: getTechniqueLabel(id),
      category: getTechniqueCategory(id) ?? 'other',
      count: weekly.reduce((s, v) => s + v, 0),
      weekly,
      trend: trendOf(weekly),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const top = mix.filter((item) => item.count > 0).sort((a, b) => b.count - a.count)[0];

  return {
    mix: mix.filter((item) => item.count > 0 || item.category !== 'other'),
    totalTechniques: total,
    blindSpot,
    gi: { giSessions, noGiSessions },
    techniques,
    accessibilitySummary: top
      ? `${top.label} make up ${top.percent}% of your logged techniques in the last 8 weeks.`
      : 'No techniques logged in the last 8 weeks.',
  };
}

export interface TechniqueDetail {
  id: TechniqueId;
  label: string;
  sessions: number;
  drilled: number;
  tried: number;
  hit: number;
  /** Hit-it rate, only once enough rolls are marked. */
  successPercent: number | null;
  markedCount: number;
  topPartners: Array<{ name: string; sessions: number; link: PartnerLink | null }>;
  lastLoggedIso: string | null;
}

/** Tries + hits needed before a success % is shown. */
export const SUCCESS_MIN_MARKED = 3;

export function buildTechniqueDetail(workouts: Workout[], id: TechniqueId): TechniqueDetail {
  let sessions = 0;
  const outcomes: Record<TechniqueOutcome, number> = { drilled: 0, tried: 0, hit: 0 };
  const partners = new Map<string, { name: string; sessions: number; link: PartnerLink | null }>();
  let lastMs = -Infinity;
  let lastLoggedIso: string | null = null;

  for (const workout of workouts) {
    if (!workout.techniques.includes(id)) {
      continue;
    }
    sessions += 1;
    const outcome = workout.techniqueOutcomes?.[id];
    if (outcome) {
      outcomes[outcome] += 1;
    }
    const ms = new Date(workout.date).getTime();
    if (ms > lastMs) {
      lastMs = ms;
      lastLoggedIso = workout.date;
    }
    for (const partner of workout.partners) {
      const key = partnerKeyOf(partner);
      if (!key) {
        continue;
      }
      const entry = partners.get(key) ?? { name: partner.trim(), sessions: 0, link: null };
      entry.sessions += 1;
      entry.link = entry.link ?? linkFor(workout, partner) ?? null;
      partners.set(key, entry);
    }
  }

  const live = outcomes.tried + outcomes.hit;
  return {
    id,
    label: getTechniqueLabel(id),
    sessions,
    drilled: outcomes.drilled,
    tried: outcomes.tried,
    hit: outcomes.hit,
    markedCount: outcomes.drilled + outcomes.tried + outcomes.hit,
    successPercent: live >= SUCCESS_MIN_MARKED ? Math.round((outcomes.hit / live) * 100) : null,
    topPartners: Array.from(partners.values())
      .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name))
      .slice(0, 3),
    lastLoggedIso,
  };
}

export function formatShortDay(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

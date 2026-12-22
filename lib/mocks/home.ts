import type {
  ActivityItem,
  HomeUserSummary,
  NextClassSummary,
  QuickAction,
  UpcomingEvent,
} from '../../types/home';
import type { NextClass } from '../../types/home';
import { toNextClassCardModel } from '../../utils/schedule';

export const HOME_USER_SUMMARY: HomeUserSummary = {
  firstName: 'Mat',
  level: 14,
  currentXP: 4820,
  nextLevelXP: 5000,
  weeklyClassesCompleted: 3,
  weeklyClassGoal: 4,
  weeklyTrainingDays: 4,
  currentStreak: 7,
  bestStreak: 30,
};

/** Check-in opens this many minutes before class and stays open until it ends. */
export const CHECK_IN_WINDOW_MINUTES = 30;

/**
 * Next class for Home, computed from the clock (call again as time passes).
 * Demo location: Central Valley (not room/format as location).
 */
export function buildNextClassSummary(
  now = new Date(),
  /** Live academy class to show instead of the demo flyer (null: none coming up). */
  live?: { next: NextClass | null; location: string },
): NextClassSummary {
  const scheduleNext = live ? live.next : toNextClassCardModel(now);
  const startsAt = scheduleNext?.startsAt ?? now.toISOString();
  const minutesUntil = (new Date(startsAt).getTime() - now.getTime()) / 60_000;
  const location = live?.location ?? 'Central Valley';
  return {
    id: scheduleNext?.id ?? (live ? '' : 'next-competition-positional'),
    title: scheduleNext?.title ?? (live ? 'No upcoming classes' : 'Competition Positional'),
    coach: scheduleNext?.coach ?? (live ? '' : 'Coach Mendes'),
    startsAt,
    room: location,
    durationMinutes: scheduleNext?.durationMinutes ?? 60,
    format: 'Gi',
    location,
    status: minutesUntil <= CHECK_IN_WINDOW_MINUTES ? (minutesUntil <= 0 ? 'live' : 'soon') : 'upcoming',
    reservationStatus: 'available',
  };
}

export const NEXT_CLASS_SUMMARY: NextClassSummary = buildNextClassSummary();

export const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'reserveClass',
    label: 'Reserve Class',
    subtitle: 'Find and reserve your next session.',
    icon: 'ticket-outline',
  },
  {
    id: 'logTraining',
    label: 'Log Training',
    subtitle: 'Record today’s rounds and notes.',
    icon: 'barbell-outline',
  },
  {
    id: 'logTechnique',
    label: 'Log Technique',
    subtitle: 'Save something you learned.',
    icon: 'bulb-outline',
  },
  {
    id: 'viewSchedule',
    label: 'View Schedule',
    subtitle: 'See all upcoming classes.',
    icon: 'calendar-outline',
  },
];

export const RECENT_ACTIVITY: ActivityItem[] = [
  {
    id: 'act-1',
    title: 'Logged open mat',
    detail: 'GI / No GI · 90 min',
    occurredAt: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: 'act-2',
    title: 'Checked in',
    detail: 'Adult/Teen BJJ (No GI)',
    occurredAt: new Date(Date.now() - 1000 * 60 * 60 * 50).toISOString(),
  },
  {
    id: 'act-3',
    title: 'Morning GI',
    detail: 'Roll Call · Band App',
    occurredAt: new Date(Date.now() - 1000 * 60 * 60 * 70).toISOString(),
  },
];

export const UPCOMING_EVENTS: UpcomingEvent[] = [
  {
    id: 'evt-1',
    title: 'Saturday Open Mat',
    dateLabel: 'Sat · Weekly',
    meta: 'GI / No GI · 10:00 AM – 12:00 PM',
  },
  {
    id: 'evt-2',
    title: 'Open Gym Weekend',
    dateLabel: 'Sat–Sun',
    meta: '10:00 AM – 5:30 PM · Tracy',
  },
];

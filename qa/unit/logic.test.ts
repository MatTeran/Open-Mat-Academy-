import { describe, expect, it } from 'vitest';

import { ACHIEVEMENT_BADGES, WEEKLY_CHALLENGES } from '../../lib/mocks/journey';
import type { Workout } from '../../types/workout';
import { buildLiveBadges, buildLiveChallenges, buildLiveStreak, weekStreaks, type JourneyVisit } from '../../utils/liveJourney';
import { EMPTY_LOG_STATE, mergeLogs, parseLogState, withDeleted, withSaved } from '../../utils/trainingLogSync';
import { buildWorkoutProgressMetrics } from '../../utils/workoutMetrics';

const log = (id: string, date = '2026-12-20T18:00:00.000Z', notes = '') => ({ id, date, notes }) as Workout;
const visit = (date: string, startTime = '18:00', isOpenMat = false): JourneyVisit => ({ date, startTime, isOpenMat });
const NOW = new Date(2026, 11, 23, 12); // Wednesday

describe('saved training logs', () => {
  it('never loses a log made offline', () => {
    const local = withSaved(EMPTY_LOG_STATE, [log('phone')]);
    expect(mergeLogs(local, [log('account')]).map((item) => item.id).sort()).toEqual(['account', 'phone']);
  });
  it('keeps an unsaved edit over the older account copy', () => {
    const local = withSaved(EMPTY_LOG_STATE, [log('a', undefined, 'new')]);
    expect(mergeLogs(local, [log('a', undefined, 'old')])[0].notes).toBe('new');
  });
  it('drops a log deleted on another phone, and keeps deleted ones deleted', () => {
    const synced = { logs: [log('gone')], dirty: [], deleted: [] };
    expect(mergeLogs(synced, [])).toEqual([]);
    expect(mergeLogs(withDeleted(synced, 'gone'), [log('gone')])).toEqual([]);
  });
  it('survives a damaged saved copy', () => {
    expect(parseLogState('{oops')).toEqual(EMPTY_LOG_STATE);
    expect(parseLogState('{"logs":5}')).toEqual(EMPTY_LOG_STATE);
  });
});

describe('real progress numbers', () => {
  it('shows zeros for a brand new member', () => {
    expect(buildLiveStreak([], NOW)).toMatchObject({ currentStreak: 0, bestStreak: 0, weeklyTrainingDays: 0 });
    const badges = buildLiveBadges(ACHIEVEMENT_BADGES, { visits: [], techniques: [] });
    expect(badges.filter((badge) => badge.isUnlocked)).toEqual([]);
    const metrics = buildWorkoutProgressMetrics([], 'all', NOW);
    expect(metrics.pastTwelveWeeks.every((week) => week.sessions === 0)).toBe(true);
  });
  it('counts weeks in a row and keeps last week’s streak alive', () => {
    const visits = [visit('2026-12-15'), visit('2026-12-08'), visit('2026-12-01'), visit('2026-11-10')];
    expect(weekStreaks(visits, NOW)).toEqual({ current: 3, best: 3 });
    expect(weekStreaks([...visits, visit('2026-12-22')], NOW).current).toBe(4);
  });
  it('counts across New Year', () => {
    const visits = [visit('2026-12-30'), visit('2027-01-05')];
    expect(weekStreaks(visits, new Date(2027, 0, 6)).current).toBe(2);
  });
  it('unlocks the first class badge on the day of the first class', () => {
    const badges = buildLiveBadges(ACHIEVEMENT_BADGES, { visits: [visit('2026-12-08'), visit('2026-12-01')], techniques: [] });
    expect(badges.find((badge) => badge.id === 'badge-first-class')).toMatchObject({ isUnlocked: true, unlockedAt: '2026-12-01' });
  });
  it('only counts this week’s classes toward weekly challenges', () => {
    const challenges = buildLiveChallenges(WEEKLY_CHALLENGES, { visits: [visit('2026-12-20'), visit('2026-12-21'), visit('2026-12-22')], techniques: [] }, NOW);
    expect(challenges.find((item) => item.id === 'weekly-train-four')).toMatchObject({ currentProgress: 2, status: 'active' });
  });
});

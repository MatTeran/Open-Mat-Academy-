import { describe, expect, it } from 'vitest';

import { isJpeg, lookInitials, placePicture } from '../../apps/coach-web/src/lib/gym-look';
import { filterLocalEvents } from '../../services/events/localEventsSearch';
import { mapNearbyLocalEvents } from '../../services/events/smoothcomp';
import { sampleFrontDesk } from '../../apps/coach/src/lib/mocks/sampleFrontDesk';
import { sampleKiosk } from '../../apps/coach/src/lib/mocks/sampleKiosk';
import { formatClock, parseClock } from '../../apps/coach/src/utils/clock';
import { formatDay, listDays, parseDay, weeklyDates } from '../../packages/shared/src/data/classDays';
import { createMemoryClassesRepository } from '../../packages/shared/src/services/repositories/classesRepository';
import { parseSignInLink } from '../../packages/shared/src/auth/signInLink';
import { sampleProgress } from '../../lib/data/sampleGym';
import { ACHIEVEMENT_BADGES, WEEKLY_CHALLENGES } from '../../lib/mocks/journey';
import type { Workout } from '../../types/workout';
import { ageGroupFor, birthYears } from '../../utils/age';
import { buildLiveBadges, buildLiveChallenges, buildLiveStreak, weekStreaks, type JourneyVisit } from '../../utils/liveJourney';
import { EMPTY_LOG_STATE, mergeLogs, parseLogState, withDeleted, withSaved } from '../../utils/trainingLogSync';
import { buildWorkoutProgressMetrics } from '../../utils/workoutMetrics';

const log = (id: string, date = '2026-12-20T18:00:00.000Z', notes = '') => ({ id, date, notes }) as Workout;
const visit = (date: string, startTime = '18:00', isOpenMat = false): JourneyVisit => ({ date, startTime, isOpenMat });
const NOW = new Date(2026, 11, 23, 12); // Wednesday

describe('local events', () => {
  const event = (id: number, title: string, groups: string[], lat = '37.55', more = {}) => ({
    id, title, url: `https://smoothcomp.com/en/event/${id}`, categoryGroups: groups, location_lat: lat,
    location_long: '-121.98', location_city: 'Fremont, CA', startdate: `2027-01-${10 + id}`, enddate: `2027-01-${10 + id}`, ...more,
  });
  const tracy = { latitude: 37.74, longitude: -121.43 };
  it('keeps nearby Jiu Jitsu, soonest first, whatever it is called', () => {
    const found = mapNearbyLocalEvents(
      [
        event(5, 'BJJ Tour East Bay 2027', ['1']),
        event(3, 'Heavy is the Crown', ['1']),
        event(1, 'Western Judo Open', ['26']),
        event(2, '2027 BJJ Tour Season Pass', ['1']),
        event(4, 'No-Gi Seminar', ['7'], '48.2'),
        event(6, 'Fake BJJ Open', ['1'], '37.55', { url: 'https://evil.example/smoothcomp.com/' }),
      ],
      tracy,
      100,
    );
    expect(found.map((item) => item.title)).toEqual(['Heavy is the Crown', 'BJJ Tour East Bay 2027']);
    expect(Math.round(found[0].distanceMiles)).toBe(33);
  });
  it('shows every event under seminars or tournaments', () => {
    const found = mapNearbyLocalEvents([event(3, 'Heavy is the Crown', ['1']), event(4, 'Leg lock seminar', ['7'])], tracy);
    expect(filterLocalEvents(found, 'seminar')).toHaveLength(1);
    expect(filterLocalEvents(found, 'tournament')).toHaveLength(1);
  });
});

describe('gym logo and banner', () => {
  const box = { width: 512, height: 512 };
  it('always fills the circle, however far it is dragged', () => {
    for (const picture of [{ width: 900, height: 300 }, { width: 200, height: 800 }]) {
      for (const move of [{ x: 0, y: 0 }, { x: 5000, y: 5000 }, { x: -5000, y: -5000 }]) {
        const at = placePicture(picture, box, 1.5, move);
        expect(at.x).toBeLessThanOrEqual(0);
        expect(at.y).toBeLessThanOrEqual(0);
        expect(at.x + at.width).toBeGreaterThanOrEqual(511.99);
        expect(at.y + at.height).toBeGreaterThanOrEqual(511.99);
      }
    }
  });
  it('knows a real JPEG, and makes initials', () => {
    expect(isJpeg(new Uint8Array(200))).toBe(false);
    expect(isJpeg(Uint8Array.from({ length: 200 }, (_, i) => [0xff, 0xd8, 0xff][i] ?? 0))).toBe(true);
    expect([lookInitials('209 Jiu Jitsu'), lookInitials('Valley Mat Club')]).toEqual(['209', 'VMC']);
  });
});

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

describe('age question', () => {
  const today = new Date(2026, 11, 23);
  it('sorts adults, teens and children', () => {
    expect(ageGroupFor(5, 1990, today)).toBe('adult');
    expect(ageGroupFor(5, 2011, today)).toBe('teen');
    expect(ageGroupFor(5, 2016, today)).toBe('child');
  });
  it('waits until the birth month is over, so nobody is counted too old', () => {
    expect(ageGroupFor(11, 2008, today)).toBe('adult');
    expect(ageGroupFor(12, 2008, today)).toBe('teen');
    expect(ageGroupFor(11, 2013, today)).toBe('teen');
    expect(ageGroupFor(12, 2013, today)).toBe('child');
    expect(ageGroupFor(1, 2027, today)).toBe('child');
  });
  it('offers this year first', () => expect(birthYears(today)[0]).toBe(2026));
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

describe('sample gym', () => {
  const cls = (id: string, date: string, startTime: string, endTime: string) =>
    ({ id, date, startTime, endTime, title: id, status: 'scheduled', instructorName: 'Coach' }) as never;
  it('front desk picks the class on now or next, with a code that is only a sample', () => {
    const data = sampleFrontDesk(
      [cls('late', '2026-12-23', '19:00', '20:30'), cls('done', '2026-12-23', '05:30', '06:30'), cls('now', '2026-12-23', '11:00', '12:30')],
      [{ classId: 'now', memberName: 'Sam Ortiz', status: 'present', checkedInAt: '2026-12-23T19:00:00Z' }] as never,
      NOW,
    );
    expect(data.class?.id).toBe('now');
    expect(data.checked_in).toBe(1);
    expect(data.token).toMatch(/^sample\?/);
  });
  it('still shows a code when the week is over', () => {
    expect(sampleFrontDesk([cls('sat', '2026-12-19', '10:00', '12:00')], [], NOW).open).toBe(true);
  });
  it('progress stays sensible on January 1', () => {
    const progress = sampleProgress({ belt: 'white', stripes: 2, promotedAt: '2026-03-01T00:00:00.000Z', nextStripeHint: '' }, new Date(2027, 0, 1, 9));
    expect(progress.mat_minutes_year).toBeGreaterThan(0);
    expect(progress.weeks).toHaveLength(12);
  });
});

describe('iPad check-in (sample gym)', () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const setup = () => {
    const attendance: { id: string; classId: string; memberName: string; status: string }[] = [];
    const api = sampleKiosk(() => ({
      members: [{ id: 'm1', fullName: 'Alex Chen' }],
      classes: [{ id: 'c1', date, startTime: '00:00', endTime: '23:59', title: 'Class', status: 'scheduled', instructorName: 'Coach' }] as never,
      attendance: attendance as never,
      checkIn: (async (input: { classId: string; memberName: string }) => {
        const row = { id: `a${attendance.length}`, classId: input.classId, memberName: input.memberName, status: 'present' };
        attendance.push(row);
        return row;
      }) as never,
      undo: async () => undefined,
    }));
    return { api, attendance };
  };
  it('checks in one person, and only once', async () => {
    const { api, attendance } = setup();
    const emma = { kind: 'family', id: 'sample-emma' } as const;
    expect(await api.tap(emma)).toMatchObject({ status: 'checked_in', names: ['Emma'], already: false });
    expect(await api.tap(emma)).toMatchObject({ already: true, undo: [] });
    expect(attendance).toHaveLength(1);
  });
  it('offers the rest of the family until they are all here', async () => {
    const { api } = setup();
    const first = await api.tap({ kind: 'family', id: 'sample-emma' });
    expect(first.status === 'checked_in' && first.more.map((item) => item.name)).toEqual(['Sarah S.', 'Leo S.']);
    await api.tap({ kind: 'family', id: 'sample-leo' });
    const last = await api.tap({ kind: 'member', id: 'sample-sarah' });
    expect(last).toMatchObject({ more: [] });
    expect((await api.people()).filter((item) => item.here)).toHaveLength(3);
  });
  it('needs two letters and never shows a full last name', async () => {
    const { api } = setup();
    expect(await api.find('s')).toEqual([]);
    expect((await api.find('smith')).map((item) => item.name)).toEqual(['Emma S.', 'Leo S.', 'Sarah S.']);
  });
});

describe('class times', () => {
  it('understands what coaches type', () => {
    expect(['5:30 PM', '5:30pm', '5 pm', '17:30', '12:00 AM', '12 pm'].map(parseClock)).toEqual(['17:30', '17:30', '17:00', '17:30', '00:00', '12:00']);
    expect(['', '5', '25:00', '13 PM', '5:75 PM', 'noon'].map(parseClock)).toEqual([null, null, null, null, null, null]);
    expect(formatClock('05:30')).toBe('5:30 AM');
  });
});

describe('weekly classes', () => {
  const kids = { title: 'Kids', date: '2026-12-29', startTime: '17:00', endTime: '17:45', instructorName: 'Coach', giType: 'gi', level: 'youth_bjj', audience: 'kids', capacity: 20 } as const;
  const meta = { instructorId: 'c', academyId: 'a' };
  it('land on the right days for 8 weeks, over New Year', () => {
    const dates = weeklyDates([1, 3, 5], '2026-12-29'); // a Tuesday
    expect(dates.slice(0, 4)).toEqual(['2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06']);
    expect(dates).toHaveLength(24);
  });
  it('reads and writes days the way people do', () => {
    const today = '2026-12-29';
    expect(['Jan 6', 'Wed, January 6', '1/6', '1/6/27', '2027-01-06', 'january 6th'].map((text) => parseDay(text, today))).toEqual(Array(6).fill('2027-01-06'));
    expect(parseDay('Dec 29', today)).toBe(today);
    expect(['', 'soon', 'Feb 30', '13/2', 'Monday'].map((text) => parseDay(text, today))).toEqual([null, null, null, null, null]);
    expect(formatDay('2027-01-06')).toBe('Wed, Jan 6');
    expect([listDays([5, 1, 3]), listDays([2]), listDays([])]).toEqual(['Monday, Wednesday and Friday', 'Tuesday', '']);
  });
  it('change or stop from one day on, and leave earlier days alone', async () => {
    const repo = createMemoryClassesRepository();
    const added = await repo.createWeekly(kids, [1, 3, 5], meta);
    await repo.updateFrom(added[2].id, { startTime: '17:30' });
    expect((await repo.list()).map((item) => item.startTime).slice(0, 4)).toEqual(['17:00', '17:00', '17:30', '17:30']);
    await repo.update(added[4].id, { capacity: 21 });
    await repo.stopFrom(added[3].id);
    expect((await repo.list()).map((item) => item.date)).toEqual(['2026-12-30', '2027-01-01', '2027-01-04']);
  });
});

describe('Coach app sign-in links', () => {
  const token = 'pkce_0123456789abcdef0123456789';
  it('reads the link the website makes', () => {
    expect(parseSignInLink(`openmat-coach://sign-in?token_hash=${token}`)).toBe(token);
    expect(parseSignInLink(`openmat-coach:///sign-in?type=email&token_hash=${token}&x=1`)).toBe(token);
  });
  it('ignores everything else', () => {
    for (const url of [null, '', 'openmat-coach://', `https://evil.test/?token_hash=${token}`, `openmat-coach://other?token_hash=${token}`, 'openmat-coach://sign-in?token_hash=short', `openmat-coach://sign-in?token_hash=${token}%22`]) {
      expect(parseSignInLink(url)).toBeNull();
    }
  });
});

import { describe, expect, it } from 'vitest';

import {
  createMemoryAnnouncementsRepository,
  createMemoryClassesRepository,
} from '@openmat/shared/services';
import type { CoachAnnouncement, CoachClass } from '@openmat/shared/types';

import { scopeAnnouncementsToAcademy, scopeClassesToAcademy } from '@/lib/data/live';
import {
  addDaysISO,
  buildLivePulse,
  defaultDevelopmentRecord,
  filterMemberProfiles,
  isRosterRow,
  mapAcademyMemberRow,
  mapDevelopmentRow,
  mapPromotionRow,
  toMemberListItem,
  toMembershipStatus,
  todayInTimeZone,
  type AcademyMemberRow,
} from '@/lib/data/live-mapping';

const row = (overrides: Partial<AcademyMemberRow> = {}): AcademyMemberRow => ({
  user_id: '11111111-1111-1111-1111-111111111111',
  full_name: 'Priya Patel',
  email: 'priya@example.com',
  role: 'member',
  membership_status: 'active',
  joined_at: '2026-03-04T10:00:00.000Z',
  belt: 'blue',
  stripes: 2,
  last_attended_at: '2026-12-20T18:05:00.000Z',
  ...overrides,
});

describe('live member mapping', () => {
  it('maps a coach_list_academy_members row into a member profile', () => {
    const profile = mapAcademyMemberRow(row(), 'Gracie Barra Test');
    expect(profile.id).toBe('11111111-1111-1111-1111-111111111111');
    expect(profile.fullName).toBe('Priya Patel');
    expect(profile.belt).toBe('blue');
    expect(profile.stripes).toBe(2);
    expect(profile.membershipStatus).toBe('active');
    expect(profile.academyName).toBe('Gracie Barra Test');
    expect(profile.journey.memberSince).toBe('2026-03-04');
    expect(toMemberListItem(profile).lastAttendedAt).toBe('2026-12-20');
    // No made-up data.
    expect(profile.achievements).toEqual([]);
    expect(profile.waivers).toEqual([]);
    expect(profile.coachNotes).toEqual([]);
    expect(profile.emergencyContact).toBeNull();
  });

  it('fills safe defaults for missing belt, stripes, name and visits', () => {
    const profile = mapAcademyMemberRow(
      row({ full_name: null, belt: null, stripes: null, last_attended_at: null, email: 'sam@x.io' }),
      'Gym',
    );
    expect(profile.fullName).toBe('sam');
    expect(profile.belt).toBe('white');
    expect(profile.stripes).toBe(0);
    expect(profile.recentClasses).toEqual([]);
    expect(mapAcademyMemberRow(row({ belt: 'rainbow', stripes: 9 }), 'Gym')).toMatchObject({
      belt: 'white',
      stripes: 4,
    });
  });

  it('keeps people waiting for approval off the roster', () => {
    expect(isRosterRow(row({ membership_status: 'pending' }))).toBe(false);
    expect(isRosterRow(row({ membership_status: 'active' }))).toBe(true);
    expect(toMembershipStatus('suspended')).toBe('paused');
    expect(toMembershipStatus(null)).toBe('active');
  });

  it('searches by name or email, case-insensitive, sorted by name', () => {
    const profiles = [
      mapAcademyMemberRow(row({ user_id: 'b', full_name: 'Zed Lowe', email: 'zed@x.io' }), 'Gym'),
      mapAcademyMemberRow(row({ user_id: 'a', full_name: 'Ana Silva', email: 'ana@x.io' }), 'Gym'),
    ];
    expect(filterMemberProfiles(profiles).map((p) => p.id)).toEqual(['a', 'b']);
    expect(filterMemberProfiles(profiles, 'ZED').map((p) => p.id)).toEqual(['b']);
    expect(filterMemberProfiles(profiles, 'ana@').map((p) => p.id)).toEqual(['a']);
    expect(filterMemberProfiles(profiles, '  ')).toHaveLength(2);
  });
});

describe('live development mapping', () => {
  it('maps member_development and promotion_history rows', () => {
    const dev = mapDevelopmentRow({
      id: 'd1',
      member_id: 'm1',
      academy_id: 'acad-1',
      belt: 'purple',
      stripes: 1,
      promotion_date: '2026-11-01',
      promoted_by_id: 'c1',
      promoted_by_name: 'Coach Ana',
      time_at_belt_started_at: '2026-01-01T12:00:00.000Z',
      updated_at: '2026-11-01T12:00:00.000Z',
    });
    expect(dev).toMatchObject({ belt: 'purple', stripes: 1, promotedByName: 'Coach Ana' });

    const entry = mapPromotionRow({
      id: 'p1',
      member_id: 'm1',
      type: 'belt',
      belt: 'purple',
      stripe: 0,
      date: '2026-01-01',
      coach_id: 'c1',
      coach_name: 'Coach Ana',
      notes: null,
      academy_id: 'acad-1',
      created_at: '2026-01-01T12:00:00.000Z',
    });
    expect(entry).toMatchObject({ type: 'belt', belt: 'purple', stripe: 0, academyId: 'acad-1' });
  });

  it('starts members without a record as white belt, no stripes', () => {
    const record = defaultDevelopmentRecord('m1', 'acad-1', '2026-12-22T00:00:00.000Z');
    expect(record).toMatchObject({ belt: 'white', stripes: 0, academyId: 'acad-1', id: '' });
  });
});

describe('gym dates', () => {
  it("uses the gym's own time zone for today", () => {
    // 05:30 UTC on Dec 23 is still Dec 22 in Los Angeles.
    const now = new Date('2026-12-23T05:30:00.000Z');
    expect(todayInTimeZone('America/Los_Angeles', now)).toBe('2026-12-22');
    expect(todayInTimeZone('Europe/London', now)).toBe('2026-12-23');
    expect(todayInTimeZone('Not/AZone', now)).toBe('2026-12-22');
    expect(todayInTimeZone(null, now)).toBe('2026-12-22');
  });

  it('adds days across month ends', () => {
    expect(addDaysISO('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('builds the live pulse from real counts only', () => {
    const pulse = buildLivePulse({
      classesToday: 3,
      checkedInToday: 12,
      reservedToday: 20,
      activeMembers: 48,
    });
    expect(pulse.map((metric) => metric.value)).toEqual(['3', '12', '20', '48']);
  });
});

function makeClass(id: string, academyId: string): CoachClass {
  return {
    id,
    title: `Class ${id}`,
    date: '2026-12-22',
    startTime: '18:00',
    endTime: '19:00',
    instructorId: 'c1',
    instructorName: 'Coach',
    giType: 'gi',
    level: 'adult_bjj',
    audience: 'adults',
    capacity: 20,
    reservedCount: 0,
    checkedInCount: 0,
    waitlistCount: 0,
    firstTimeVisitorCount: 0,
    status: 'scheduled',
    isOpenMat: false,
    isSeminar: false,
    recurrence: 'none',
    academyId,
    locationId: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    cancelledAt: null,
  };
}

describe('academy scoping', () => {
  it("never lists, reads or cancels another gym's classes", async () => {
    const inner = createMemoryClassesRepository([
      makeClass('mine', 'acad-1'),
      makeClass('theirs', 'acad-2'),
    ]);
    const repo = scopeClassesToAcademy(inner, 'acad-1');
    expect((await repo.list()).map((c) => c.id)).toEqual(['mine']);
    expect(await repo.getById('theirs')).toBeNull();
    expect(await repo.cancel('theirs')).toBeNull();
    expect((await inner.getById('theirs'))?.status).toBe('scheduled');
    expect((await repo.getById('mine'))?.id).toBe('mine');
  });

  it("never reads or publishes another gym's announcements", async () => {
    const base: Omit<CoachAnnouncement, 'id' | 'academyId'> = {
      title: 'Hi',
      body: 'Body',
      category: 'general',
      audience: 'all',
      status: 'draft',
      authorId: 'c1',
      authorName: 'Coach',
      scheduledAt: null,
      publishedAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      pushEnabled: false,
    };
    const inner = createMemoryAnnouncementsRepository([
      { ...base, id: 'a1', academyId: 'acad-1' },
      { ...base, id: 'a2', academyId: 'acad-2' },
    ]);
    const repo = scopeAnnouncementsToAcademy(inner, 'acad-1');
    expect(await repo.getById('a2')).toBeNull();
    expect(await repo.publish('a2')).toBeNull();
    expect((await inner.getById('a2'))?.status).toBe('draft');
    expect((await repo.publish('a1'))?.status).toBe('published');
  });
});

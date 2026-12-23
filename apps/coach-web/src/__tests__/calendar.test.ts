import { describe, expect, it } from 'vitest';

import { GET } from '../app/api/calendar/route';
import { buildIcs } from '../lib/calendar/ics';

describe('class calendar file', () => {
  it('builds an event with time, title and escaped location', () => {
    const ics = buildIcs({
      title: 'All Levels Gi',
      start: new Date('2026-12-22T02:00:00Z'),
      end: new Date('2026-12-22T03:15:00Z'),
      location: '1209 Sample Ave, Modesto, CA',
      uid: 'x',
    });
    expect(ics).toContain('DTSTART:20261222T020000Z');
    expect(ics).toContain('DTEND:20261222T031500Z');
    expect(ics).toContain('SUMMARY:All Levels Gi');
    expect(ics).toContain('LOCATION:1209 Sample Ave\\, Modesto\\, CA');
  });

  it('rejects links without a valid time', async () => {
    const res = GET(new Request('https://x.test/api/calendar?title=a&start=nope&end=1') as never);
    expect(res.status).toBe(400);
  });

  it('returns a calendar file for a valid link', async () => {
    const url =
      'https://x.test/api/calendar?title=Open%20Mat&start=2026-12-27T18:00:00.000Z&end=2026-12-27T20:00:00.000Z&location=Modesto';
    const res = GET(new Request(url) as never);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/calendar');
    expect(await res.text()).toContain('SUMMARY:Open Mat');
  });
});

import { isCheckInToken, shortName } from '../lib/front-desk';

describe('front desk helpers', () => {
  it('shows first name and last initial only', () => {
    expect(shortName('Priya Patel')).toBe('Priya P.');
    expect(shortName('Luis de la Hoya')).toBe('Luis H.');
    expect(shortName('Jordan')).toBe('Jordan');
    expect(shortName('  ')).toBe('Member');
  });
  it('accepts only real check-in codes', () => {
    expect(isCheckInToken('00000000-0000-0000-0000-00000000c201.59312345.0123456789abcdef0123')).toBe(true);
    expect(isCheckInToken('javascript:alert(1)')).toBe(false);
    expect(isCheckInToken('abc.123.def')).toBe(false);
    expect(isCheckInToken('sample')).toBe(true);
    expect(isCheckInToken('sample/../x')).toBe(false);
  });
});

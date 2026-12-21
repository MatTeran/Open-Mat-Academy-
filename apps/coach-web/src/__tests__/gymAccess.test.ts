import { beforeEach, describe, expect, it } from 'vitest';

import {
  demoCreateInvite,
  demoNewCode,
  demoOverview,
  demoReview,
  demoSetApproval,
  makeJoinCode,
  resetDemoGyms,
} from '@/lib/gym-access/demoStore';
import {
  codeLink,
  formatCode,
  inviteLink,
  mailtoHref,
  smsHref,
} from '@/lib/gym-access/links';
import { displayName } from '@/lib/gym-access/service';

describe('join links', () => {
  it('builds invite and code links', () => {
    expect(inviteLink('https://coach.mygi.app', 'abc123')).toBe(
      'https://coach.mygi.app/join?invite=abc123',
    );
    expect(codeLink('https://coach.mygi.app', 'K7M2QX')).toBe(
      'https://coach.mygi.app/join?code=K7M2QX',
    );
  });

  it('writes a ready-to-send text and email', () => {
    const link = 'https://coach.mygi.app/join?invite=abc';
    expect(decodeURIComponent(smsHref('Open Mat', link))).toContain(`join Open Mat on My Gi`);
    expect(decodeURIComponent(smsHref('Open Mat', link))).toContain(link);
    const mail = mailtoHref('a@b.com', 'Open Mat', link);
    expect(mail.startsWith('mailto:a%40b.com?subject=')).toBe(true);
    expect(decodeURIComponent(mail)).toContain(link);
  });

  it('formats codes so they are easy to read out loud', () => {
    expect(formatCode('K7M2QX')).toBe('K7M 2QX');
    expect(formatCode('ABCD')).toBe('ABCD');
  });
});

describe('join codes', () => {
  it('uses 6 unambiguous characters', () => {
    for (let i = 0; i < 200; i += 1) {
      const code = makeJoinCode();
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    }
  });
});

describe('demo gym tools', () => {
  beforeEach(() => resetDemoGyms());

  it('approves people waiting to join', () => {
    const before = demoOverview('academy-a', true);
    expect(before.pending.length).toBeGreaterThan(0);
    const first = before.pending[0];
    expect(demoReview('academy-a', first.membershipId)?.name).toBe(first.name);
    expect(demoOverview('academy-a', true).pending.map((p) => p.membershipId)).not.toContain(
      first.membershipId,
    );
  });

  it('changes the approval setting and the code', () => {
    demoSetApproval('academy-a', false);
    expect(demoOverview('academy-a', true).requiresApproval).toBe(false);
    const oldCode = demoOverview('academy-a', true).joinCode;
    let fresh = demoNewCode('academy-a');
    while (fresh === oldCode) fresh = demoNewCode('academy-a');
    expect(demoOverview('academy-a', true).joinCode).toBe(fresh);
  });

  it('records invites, newest first', () => {
    demoCreateInvite('academy-a', null);
    const token = demoCreateInvite('academy-a', 'sam@example.com');
    const invites = demoOverview('academy-a', true).invites;
    expect(invites[0].token).toBe(token);
    expect(invites[0].email).toBe('sam@example.com');
    expect(invites).toHaveLength(2);
  });

  it('keeps gyms separate', () => {
    demoSetApproval('academy-a', false);
    expect(demoOverview('academy-b', true).requiresApproval).toBe(true);
  });
});

describe('display names', () => {
  it('falls back to email, then a placeholder', () => {
    expect(displayName('  Ava  ', 'a@b.com')).toBe('Ava');
    expect(displayName(null, 'a@b.com')).toBe('a@b.com');
    expect(displayName('', null)).toBe('New member');
  });
});

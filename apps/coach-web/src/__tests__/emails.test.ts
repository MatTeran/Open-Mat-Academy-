import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { cleanTokenHash, commandCenterLink, linkTarget, passwordProblem } from '../lib/auth/confirmLink';
import { accountDeletedEmail, gymClosedEmail, newOwnerEmail } from '../lib/email/accountDeleted';
import { coachInviteHtml, coachInviteSubject, coachInviteText } from '../lib/email/coachInvite';
import { parentPermissionHtml, parentPermissionText } from '../lib/email/parentPermission';
import { safeNext } from '../lib/gym-signup';
import { cleanToken, fingerprint, newToken } from '../lib/parentToken';

const link = 'https://coach.my-gi.app/coach-invite?token=0123456789abcdef0123456789abcdef';

describe('coach invite email', () => {
  it('uses the real owner and gym names', () => {
    const invite = { gym: 'My Gi Demo Gym', inviter: 'Maria Lopez', link };
    expect(coachInviteSubject(invite)).toBe('Maria Lopez invited you to coach at My Gi Demo Gym');
    expect(coachInviteHtml(invite)).not.toContain('209');
    expect(coachInviteText(invite)).toContain(link);
  });
  it('still reads well without an owner name', () => {
    expect(coachInviteSubject({ gym: 'My Gi Demo Gym', inviter: null })).toBe('My Gi Demo Gym invited you to coach');
  });
  it('treats names as text, never as code', () => {
    const html = coachInviteHtml({ gym: '<img src=x onerror=alert(1)>', inviter: '"><a href="https://evil.test">', link });
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('href="https://evil.test"');
    expect(coachInviteSubject({ gym: 'A\r\nBcc: x@evil.test', inviter: null })).not.toMatch(/[\r\n]/);
  });
});

describe('account deleted emails', () => {
  it('says what happened and that dues are separate', () => {
    expect(accountDeletedEmail().html).toContain('gym membership or dues');
    expect(newOwnerEmail('209 Jiu Jitsu').subject).toBe('You now own 209 Jiu Jitsu on My Gi');
  });
  it('treats gym names as text', () => {
    const name = '<img src=x>\r\nBcc: x@evil.test';
    for (const email of [newOwnerEmail(name), gymClosedEmail(name)]) {
      expect(email.html).not.toContain('<img src=x>');
      expect(email.subject).not.toMatch(/[\r\n]/);
    }
  });
});

describe('asking a parent', () => {
  it('sends the parent their link, and says nothing happens without a yes', () => {
    const url = `https://coach.my-gi.app/parent-ok?token=${newToken()}`;
    for (const body of [parentPermissionHtml(url), parentPermissionText(url)]) {
      expect(body).toContain(url);
      expect(body).toContain('Nothing happens until you say yes');
    }
  });
  it('makes a new link every time and ignores anything that is not ours', () => {
    expect(newToken()).not.toBe(newToken());
    expect(cleanToken(newToken())).toMatch(/^[a-f0-9]{48}$/);
    for (const bad of ['', 'abc', "' or 1=1", null, 5, '<script>']) expect(cleanToken(bad)).toBeNull();
    expect(fingerprint('teen-secret')).toHaveLength(64);
  });
});

describe('emailed links', () => {
  it('sends people back where they came from', () => {
    expect(linkTarget('openmat://').source).toBe('member-app');
    expect(linkTarget('openmat://auth/reset').source).toBe('member-app');
    expect(linkTarget('openmat-coach://auth/reset').source).toBe('coach-app');
    expect(linkTarget('https://admin.my-gi.app/auth/callback?next=/reset-password').source).toBe('command-center');
    const page = '/coach-invite?token=0123456789abcdef0123456789abcdef';
    expect(linkTarget(`https://coach.my-gi.app/auth/callback?next=${encodeURIComponent(page)}`).next).toBe(page);
  });
  it('never sends anyone to another website', () => {
    for (const to of ['https://evil.test/auth/callback?next=https://evil.test', 'javascript:alert(1)', '', undefined]) {
      expect(linkTarget(to)).toEqual({ source: 'web', next: '/command-center' });
    }
    expect(safeNext('/coach-invite?token=abc&next=//evil.test')).toBe('/command-center');
    expect(cleanTokenHash('abc"><script>')).toBeNull();
    expect(commandCenterLink('pkce_0123456789abcdef', 'recovery')).toContain('https://admin.my-gi.app/auth/callback?');
  });
  it('checks a new password before using up anything', () => {
    expect(passwordProblem('short', 'short')).toBe('short');
    expect(passwordProblem('long enough', 'long enougH')).toBe('match');
    expect(passwordProblem('long enough', 'long enough')).toBeNull();
  });
  it('every Supabase email has a working My Gi link', () => {
    for (const [file, type] of [['sign-in', 'email'], ['confirm-sign-up', 'email'], ['reset-password', 'recovery']]) {
      const html = readFileSync(join(__dirname, `../../../../supabase/templates/${file}.html`), 'utf8');
      expect(html).toContain(`/auth/confirm?token_hash={{ .TokenHash }}&amp;type=${type}&amp;to={{ .RedirectTo }}`);
      expect(html).toContain('/sign-logo.png');
    }
  });
});

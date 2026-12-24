import { describe, expect, it } from 'vitest';

import { publicSiteRedirect } from '@/lib/publicSite';

describe('my-gi.app', () => {
  it('shows the privacy policy, and sends the front page there for now', () => {
    expect(publicSiteRedirect('my-gi.app', '/privacy')).toBeNull();
    expect(publicSiteRedirect('my-gi.app', '/')).toBe('https://my-gi.app/privacy');
  });
  it('never shows Coach Web at the public address', () => {
    expect(publicSiteRedirect('my-gi.app', '/join', '?code=ABC')).toBe('https://coach.my-gi.app/join?code=ABC');
    expect(publicSiteRedirect('MY-GI.app', '/login')).toBe('https://coach.my-gi.app/login');
    expect(publicSiteRedirect('my-gi.app', '//evil.example')).toBe('https://coach.my-gi.app//evil.example');
  });
  it('leaves Coach Web alone', () => {
    for (const host of ['coach.my-gi.app', 'my-gi-coach.vercel.app', 'localhost:3100', null]) {
      expect(publicSiteRedirect(host, '/login')).toBeNull();
      expect(publicSiteRedirect(host, '/')).toBeNull();
    }
  });
});

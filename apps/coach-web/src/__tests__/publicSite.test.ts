import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { publicSiteRedirect } from '@/lib/publicSite';

describe('my-gi.app', () => {
  it('shows the website and the privacy policy', () => {
    for (const path of ['/', '/styles.css', '/site.js', '/img/logo2.webp', '/privacy']) {
      expect(publicSiteRedirect('my-gi.app', path)).toBeNull();
      expect(publicSiteRedirect('www.my-gi.app', path)).toBeNull();
    }
  });
  it('has every file the website asks for, and serves it', async () => {
    const site = join(__dirname, '../../../website');
    const html = readFileSync(join(site, 'index.html'), 'utf8');
    const files = [...html.matchAll(/(?:src|href)="((?:img\/|styles|site)[^"]*)"/g)].map((match) => match[1]);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      expect(existsSync(join(site, file)), file).toBe(true);
      expect(publicSiteRedirect('my-gi.app', `/${file}`)).toBeNull();
    }
    expect(html).not.toContain('noindex');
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

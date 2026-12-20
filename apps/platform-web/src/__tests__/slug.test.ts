import { describe, expect, it } from 'vitest';

import { slugify } from '@/lib/utils/slug';

describe('slugify', () => {
  it('makes URL-safe slugs', () => {
    expect(slugify('Gold Jiu Jitsu — Tracy!', 'academy')).toBe('gold-jiu-jitsu-tracy');
  });

  it('strips accents', () => {
    expect(slugify('Academia São Paulo', 'academy')).toBe('academia-sao-paulo');
  });

  it('never returns an empty slug for names without Latin letters', () => {
    expect(slugify('柔術', 'academy')).toBe('academy');
    expect(slugify('   ', 'org')).toBe('org');
  });
});

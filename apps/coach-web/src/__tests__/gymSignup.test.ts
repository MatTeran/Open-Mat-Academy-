import { describe, expect, it } from 'vitest';

import { cleanLine, safeNext, startPath } from '../lib/gym-signup';

describe('gym sign-up', () => {
  it('only lets a sign-in link open our own pages', () => {
    expect(safeNext('/start?gym=209%20Jiu%20Jitsu')).toBe('/start?gym=209%20Jiu%20Jitsu');
    for (const bad of ['https://evil.test', '//evil.test', '/start//evil.test', '/start?x=https://evil.test', '/members', null, '']) {
      expect(safeNext(bad)).toBe('/command-center');
    }
  });
  it('keeps every gym name link acceptable to the sign-in link check', () => {
    for (const name of ['209 Jiu Jitsu', "O'Brien's BJJ (Main) & Co!", 'Académia São José*', '柔術']) {
      expect(safeNext(startPath(name))).toBe(startPath(name));
    }
    expect(startPath('   ')).toBe('/start');
  });
  it('tidies typed text', () => {
    expect(cleanLine('  River\n bank  BJJ ', 80)).toBe('River bank BJJ');
    expect(cleanLine('x'.repeat(100), 80)).toHaveLength(80);
    expect(cleanLine(null, 10)).toBe('');
  });
});

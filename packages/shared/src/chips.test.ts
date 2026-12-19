import { describe, expect, it } from 'vitest';
import { chipsToBb } from './chips';

describe('chipsToBb', () => {
  it('chipsToBb shows 250 chips as 2.5bb', () => {
    expect(chipsToBb(250)).toBe('2.5');
  });

  it('chipsToBb never shows floating-point noise (e.g. 30 chips is 0.3bb)', () => {
    expect(chipsToBb(30)).toBe('0.3');
    expect(chipsToBb(10)).toBe('0.1');
    expect(chipsToBb(70)).toBe('0.7');
    expect(chipsToBb(-150)).toBe('-1.5');
    expect(chipsToBb(10000)).toBe('100');
    expect(chipsToBb(125)).toBe('1.25');
  });

  it('works with other blind sizes and rejects non-integers', () => {
    expect(chipsToBb(500, 200)).toBe('2.5');
    expect(() => chipsToBb(1.5)).toThrow(RangeError);
  });
});

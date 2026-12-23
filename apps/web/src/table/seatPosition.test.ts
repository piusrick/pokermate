import { describe, expect, it } from 'vitest';
import { seatPosition } from './format';

describe('seat positions', () => {
  it('puts the hero at the bottom and spaces seats evenly by default', () => {
    expect(seatPosition(0, 6, { x: 40, y: 40 }, 0)).toEqual({ left: 50, top: 90 });
    const top = seatPosition(3, 6, { x: 40, y: 40 }, 0);
    expect(top.left).toBeCloseTo(50);
    expect(top.top).toBeCloseTo(10);
  });

  it('with a gap round the hero, the seats beside the hero sit further away (crowded phone table)', () => {
    const r = { x: 37, y: 41 };
    const gap = (50 * Math.PI) / 180;
    const even = seatPosition(9, 10, r, 0);
    const spaced = seatPosition(9, 10, r, 0, gap);
    const hero = seatPosition(0, 10, r, 0, gap);
    const dist = (p: { left: number; top: number }) =>
      Math.hypot(p.left - hero.left, p.top - hero.top);
    expect(dist(spaced)).toBeGreaterThan(dist(even));
    // Mirror image either side of the hero, and the opposite seat stays at the top.
    const left = seatPosition(1, 10, r, 0, gap);
    expect(left.left - 50).toBeCloseTo(50 - spaced.left);
    expect(seatPosition(5, 10, r, 0, gap).top).toBeCloseTo(50 - r.y);
  });

  it('leaves the top of the table free for the dealer at every table size', () => {
    const r = { x: 44, y: 40 };
    const gap = (36 * Math.PI) / 180;
    for (let n = 2; n <= 10; n++) {
      const spots = Array.from({ length: n }, (_, i) => seatPosition(i, n, r, 0, 0, gap));
      expect(spots[0]!.top).toBeCloseTo(90);
      for (const p of spots) expect(p.top < 50 && Math.abs(p.left - 50) < 20).toBe(false);
      // Clockwise: up the left side, then down the right.
      const left = spots.slice(1, 1 + Math.ceil((n - 1) / 2));
      const right = spots.slice(1 + left.length);
      expect(left.every((p) => p.left < 50)).toBe(true);
      expect(right.every((p) => p.left > 50)).toBe(true);
      expect(left.map((p) => p.top)).toEqual(left.map((p) => p.top).sort((a, b) => b - a));
      expect(right.map((p) => p.top)).toEqual(right.map((p) => p.top).sort((a, b) => a - b));
    }
  });
});

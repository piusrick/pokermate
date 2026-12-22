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
});

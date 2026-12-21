import { describe, expect, it } from 'vitest';
import { createHand, legalActions, playerView, seededRng, type HandState } from '@pokermate/engine';
import {
  applyMood,
  CALM,
  getProfile,
  HUMAN,
  isSlip,
  thinkingTime,
  thoughtFor,
  tiltAfterHand,
  tiltFor,
} from '../src/index';
import { measurePreflop } from './simulate';

const SEED = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';

function sixMax(): HandState {
  return createHand(
    {
      tableSize: 6,
      buttonSeat: 0,
      seats: [0, 1, 2, 3, 4, 5].map((seat) => ({
        seat,
        name: `B${seat}`,
        isHero: false,
        stack: 10000,
      })),
    },
    { seed: SEED },
  );
}

describe('human touches', () => {
  it('a calm bot plays its profile exactly as written', () => {
    const tag = getProfile('tag');
    expect(applyMood(tag, CALM)).toBe(tag);
  });

  it('tilt loosens a bot: wider opens and calls, lighter postflop calls, more bluffs', () => {
    const tag = getProfile('tag');
    const tilted = applyMood(tag, { tilt: 1, slip: false });
    expect(tilted.preflop.open.early).toBeGreaterThan(tag.preflop.open.early);
    expect(tilted.preflop.vsRaise.call).toBeGreaterThan(tag.preflop.vsRaise.call);
    expect(tilted.postflop.callFactor).toBeLessThan(tag.postflop.callFactor);
    expect(tilted.postflop.bluff).toBeGreaterThan(tag.postflop.bluff);
    for (const v of Object.values(tilted.preflop.open)) expect(v).toBeLessThanOrEqual(1);
  });

  it('a tilted bot plays more hands than the same bot calm (2,000 hands)', () => {
    const calm = measurePreflop('tag', 2000, SEED);
    const tilted = measurePreflop('tag', 2000, SEED, 'medium', { tilt: 1, slip: false });
    expect(tilted.vpip).toBeGreaterThan(calm.vpip + 3);
  });

  it('a slip makes one decision careless: wider preflop and lighter calls', () => {
    const nit = getProfile('nit');
    const slip = applyMood(nit, { tilt: 0, slip: true });
    expect(slip.preflop.jitter).toBeCloseTo(nit.preflop.jitter + HUMAN.mistakes.preflopSlip);
    expect(slip.postflop.callFactor).toBeCloseTo(nit.postflop.callFactor * 0.65);
  });

  it('Easy bots slip more often than Medium, and Medium more than Hard', () => {
    const rate = (d: 'easy' | 'medium' | 'hard') => {
      let n = 0;
      for (let i = 0; i < 10_000; i++) if (isSlip(i / 10_000, d)) n++;
      return n / 10_000;
    };
    expect(rate('easy')).toBeGreaterThan(rate('medium'));
    expect(rate('medium')).toBeGreaterThan(rate('hard'));
    expect(rate('hard')).toBeGreaterThan(0);
  });

  it('losing 40bb or more in a hand starts tilt for 6 hands, which then wears off', () => {
    let left = tiltAfterHand(0, -12_000, 300);
    expect(left).toBe(6);
    expect(tiltFor('maniac', left)).toBe(1);
    expect(tiltFor('nit', left)).toBeLessThan(tiltFor('lag', left));
    for (let i = 0; i < 6; i++) left = tiltAfterHand(left, 500, 300);
    expect(left).toBe(0);
    expect(tiltFor('maniac', left)).toBe(0);
    expect(tiltAfterHand(0, -11_700, 300)).toBe(0);
  });

  it('thinking time: quick folds, slower big decisions, sometimes a long think, never at fastest speed', () => {
    const h = sixMax();
    const legal = legalActions(h)!;
    const view = playerView(h, legal.seat);
    expect(thoughtFor({ type: 'fold' }, legal, view)).toBe('quick');
    expect(thoughtFor({ type: 'raise', to: 750 }, legal, view)).toBe('hard');
    expect(thoughtFor({ type: 'allIn', to: 10000 }, legal, view)).toBe('hard');
    const rng = seededRng(SEED);
    let quick = 0;
    let hard = 0;
    let tanks = 0;
    for (let i = 0; i < 2000; i++) {
      quick += thinkingTime('quick', 800, rng).ms;
      const t = thinkingTime('hard', 800, rng);
      hard += t.ms;
      if (t.tank) tanks++;
      expect(t.ms).toBeLessThanOrEqual(HUMAN.thinking.maxMs);
    }
    expect(hard / 2000).toBeGreaterThan((quick / 2000) * 2.5);
    expect(tanks).toBeGreaterThan(40);
    expect(tanks).toBeLessThan(200);
    expect(thinkingTime('hard', 0, rng)).toEqual({ ms: 0, tank: false });
    // Same seed, same times.
    expect(thinkingTime('normal', 800, seededRng('a'.repeat(32)))).toEqual(
      thinkingTime('normal', 800, seededRng('a'.repeat(32))),
    );
  });
});

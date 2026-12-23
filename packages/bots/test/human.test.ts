import { describe, expect, it } from 'vitest';
import { createHand, legalActions, playerView, seededRng, type HandState } from '@pokermate/engine';
import {
  applyMood,
  CALM,
  confidenceFor,
  drawForm,
  getProfile,
  HUMAN,
  isSlip,
  NO_WINS,
  thinkingTime,
  thoughtFor,
  tiltAfterHand,
  tiltFor,
  winsAfterHand,
  validateProfile,
  PROFILE_IDS,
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

describe('form today', () => {
  it('about half the bots have a normal day, and the rest split between sharp and off', () => {
    const count = { off: 0, normal: 0, sharp: 0 };
    const rng = seededRng(SEED);
    for (let i = 0; i < 4000; i++) count[drawForm(rng)]++;
    expect(count.normal / 4000).toBeCloseTo(0.5, 1);
    expect(count.off / 4000).toBeCloseTo(0.25, 1);
    expect(count.sharp / 4000).toBeCloseTo(0.25, 1);
    // Same seed, same form.
    expect(drawForm(seededRng(SEED))).toBe(drawForm(seededRng(SEED)));
  });

  it('a normal day leaves the profile exactly as written', () => {
    const tag = getProfile('tag');
    expect(applyMood(tag, { ...CALM, form: 'normal', confidence: 0 })).toBe(tag);
  });

  it('an off day: more limps and loose calls, fewer 3-bets, c-bets and value bets', () => {
    const tag = getProfile('tag');
    const off = applyMood(tag, { ...CALM, form: 'off' });
    expect(off.preflop.limp).toBeGreaterThan(tag.preflop.limp);
    expect(off.preflop.vsRaise.call).toBeGreaterThan(tag.preflop.vsRaise.call);
    expect(off.preflop.vsRaise.threeBet).toBeLessThan(tag.preflop.vsRaise.threeBet);
    expect(off.postflop.cbet).toBeLessThan(tag.postflop.cbet);
    expect(off.postflop.valueBet).toBeGreaterThan(tag.postflop.valueBet);
    expect(off.postflop.callFactor).toBeLessThan(tag.postflop.callFactor);
  });

  it('a sharp day: more 3-bets, c-bets and value bets, and calls closer to the right price', () => {
    for (const id of PROFILE_IDS) {
      const p = getProfile(id);
      const sharp = applyMood(p, { ...CALM, form: 'sharp' });
      expect(sharp.preflop.vsRaise.threeBet).toBeGreaterThan(p.preflop.vsRaise.threeBet);
      expect(sharp.postflop.cbet).toBeGreaterThan(p.postflop.cbet);
      expect(sharp.postflop.valueBet).toBeLessThan(p.postflop.valueBet);
      expect(Math.abs(sharp.postflop.callFactor - 1)).toBeLessThanOrEqual(
        Math.abs(p.postflop.callFactor - 1),
      );
    }
  });

  it('bots slip more on an off day and less on a sharp day, at every difficulty', () => {
    const rate = (d: 'easy' | 'medium' | 'hard', form: 'off' | 'normal' | 'sharp') => {
      let n = 0;
      for (let i = 0; i < 10_000; i++) if (isSlip(i / 10_000, d, form)) n++;
      return n;
    };
    for (const d of ['easy', 'medium', 'hard'] as const) {
      expect(rate(d, 'off')).toBeGreaterThan(rate(d, 'normal'));
      expect(rate(d, 'normal')).toBeGreaterThan(rate(d, 'sharp'));
    }
  });

  it('an off day can be spotted from play: more hands entered, fewer of them raised (3,000 hands)', () => {
    const normal = measurePreflop('tag', 3000, SEED);
    const off = measurePreflop('tag', 3000, SEED, 'medium', { ...CALM, form: 'off' });
    expect(off.vpip).toBeGreaterThan(normal.vpip + 2);
    expect(off.pfr / off.vpip).toBeLessThan(normal.pfr / normal.vpip - 0.1);
  });
});

describe('confidence after a winning run', () => {
  const bb = 300;

  it('winning two pots of 5bb or more in a row lifts confidence for 6 hands, which then wears off', () => {
    let w = winsAfterHand(NO_WINS, 10 * bb, bb);
    expect(confidenceFor('maniac', w.handsLeft)).toBe(0);
    w = winsAfterHand(w, 5 * bb, bb);
    expect(w.handsLeft).toBe(6);
    expect(confidenceFor('maniac', w.handsLeft)).toBe(1);
    expect(confidenceFor('nit', w.handsLeft)).toBeLessThan(confidenceFor('lag', w.handsLeft));
    for (let i = 0; i < 6; i++) w = winsAfterHand(w, 0, bb);
    expect(w.handsLeft).toBe(0);
    expect(confidenceFor('maniac', w.handsLeft)).toBe(0);
  });

  it('folding or losing a blind keeps the run alive; a real loss ends it; a small steal does not count', () => {
    const one = winsAfterHand(NO_WINS, 10 * bb, bb);
    expect(winsAfterHand(winsAfterHand(one, 0, bb), 5 * bb, bb).handsLeft).toBe(6);
    expect(winsAfterHand(winsAfterHand(one, -bb, bb), 5 * bb, bb).handsLeft).toBe(6);
    expect(winsAfterHand(winsAfterHand(one, -4 * bb, bb), 5 * bb, bb).handsLeft).toBe(0);
    expect(winsAfterHand(one, 1.5 * bb, bb).handsLeft).toBe(0);
  });

  it('a loss big enough to tilt a bot ends its confidence at once', () => {
    const lifted = winsAfterHand(winsAfterHand(NO_WINS, 10 * bb, bb), 10 * bb, bb);
    expect(winsAfterHand(lifted, -40 * bb, bb)).toEqual(NO_WINS);
  });

  it('a confident bot raises, bets and bluffs more, but does not call more loosely as a tilted one does', () => {
    const tag = getProfile('tag');
    const up = applyMood(tag, { ...CALM, confidence: 1 });
    expect(up.preflop.open.late).toBeGreaterThan(tag.preflop.open.late);
    expect(up.preflop.vsRaise.threeBet).toBeGreaterThan(tag.preflop.vsRaise.threeBet);
    expect(up.postflop.cbet).toBeGreaterThan(tag.postflop.cbet);
    expect(up.postflop.bluff).toBeGreaterThan(tag.postflop.bluff);
    expect(up.postflop.callFactor).toBe(tag.postflop.callFactor);
    expect(up.preflop.vsRaise.call).toBe(tag.preflop.vsRaise.call);
  });

  it('a confident bot raises more hands than the same bot calm (3,000 hands)', () => {
    const calm = measurePreflop('tag', 3000, SEED);
    const up = measurePreflop('tag', 3000, SEED, 'medium', { ...CALM, confidence: 1 });
    expect(up.pfr).toBeGreaterThan(calm.pfr + 2);
  });

  it('every mix of moods still gives a playable profile', () => {
    for (const id of PROFILE_IDS)
      for (const form of ['off', 'normal', 'sharp'] as const)
        for (const tilt of [0, 1])
          for (const confidence of [0, 1])
            for (const slip of [false, true])
              expect(() =>
                validateProfile(applyMood(getProfile(id), { form, tilt, confidence, slip })),
              ).not.toThrow();
  });
});

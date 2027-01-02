import { describe, expect, it } from 'vitest';
import type { Action } from '@pokermate/shared';
import targetsJson from '../../../data/stats/targets.json';
import {
  allInAdjusted,
  findLeaks,
  luckLine,
  report,
  validateTargets,
  type PlayerHand,
  type TargetsFile,
} from '../src/index';
import { BB, c, f, k, play, r, UTG } from './helpers';

describe('leak finder', () => {
  it('targets file validates; a bad file is refused with the reason', () => {
    expect(validateTargets(targetsJson).ok).toBe(true);
    const bad = (patch: object) => validateTargets({ ...targetsJson, ...patch });
    expect(bad({ schemaVersion: 2 })).toEqual({ ok: false, error: 'schemaVersion must be 1' });
    expect(bad({ minHands: 0 })).toMatchObject({ ok: false });
    expect(bad({ minChances: 0 })).toMatchObject({ ok: false });
    expect(bad({ targets: [{ stat: 'luck', position: 'all', min: 1, max: 2 }] })).toEqual({
      ok: false,
      error: 'Target 1: unknown stat "luck"',
    });
    expect(bad({ targets: [{ stat: 'vpip', position: 'XX', min: 1, max: 2 }] })).toEqual({
      ok: false,
      error: 'Target 1: unknown position "XX"',
    });
    expect(bad({ targets: [{ stat: 'vpip', position: 'UTG', min: 20, max: 10 }] })).toMatchObject({
      ok: false,
      error: 'Target 1: min and max must be 0 to 100, min no more than max',
    });
    const twice = { stat: 'vpip', position: 'UTG', min: 1, max: 2 };
    expect(bad({ targets: [twice, twice] })).toMatchObject({
      ok: false,
      error: 'Target 2: vpip at UTG appears twice',
    });
  });

  // UTG opens every hand: VPIP and PFR at UTG are 100%.
  const opens = (n: number): PlayerHand[] =>
    Array.from({ length: n }, () => ({ seat: UTG, history: play([r(750), f, f, f, f, f]) }));
  const file: TargetsFile = {
    schemaVersion: 1,
    minHands: 5,
    minChances: 1,
    targets: [
      { stat: 'vpip', position: 'UTG', min: 12, max: 16 },
      { stat: 'pfr', position: 'UTG', min: 100, max: 100 },
      { stat: 'vpip', position: 'BTN', min: 30, max: 50 },
      { stat: 'threeBet', position: 'all', min: 5, max: 10 },
    ],
  };

  it('a stat outside its target range is flagged with the position, value and range', () => {
    const checks = findLeaks(report(opens(6)), file);
    expect(checks[0]).toEqual({
      target: file.targets[0],
      hands: 6,
      chances: 6,
      value: 100,
      status: 'high',
    });
    expect(checks[1]!.status).toBe('ok');
  });

  it('no flag when there are too few hands (sample size shown instead)', () => {
    const checks = findLeaks(report(opens(4)), file);
    expect(checks[0]).toMatchObject({ hands: 4, value: 100, status: 'tooFew' });
    // No hands at all at the button, and no chance to 3-bet yet.
    expect(checks[2]).toMatchObject({ hands: 0, value: null, status: 'tooFew' });
    expect(findLeaks(report(opens(6)), file)[3]).toMatchObject({ value: null, status: 'tooFew' });
  });
});

describe('target checks and real chances', () => {
  it('target checks need 20 chances, not just 50 hands', () => {
    // 60 hands where UTG opens; in `n` of them the big blind 3-bets and UTG folds.
    const hands = (n: number): PlayerHand[] =>
      Array.from({ length: 60 }, (_, i) => ({
        seat: UTG,
        history: play(i < n ? [r(750), f, f, f, f, r(2400), f] : [r(750), f, f, f, f, f]),
      }));
    const file = {
      ...(targetsJson as unknown as TargetsFile),
      targets: [{ stat: 'foldToThreeBet' as const, position: 'all' as const, min: 40, max: 65 }],
    };
    expect(findLeaks(report(hands(3)), file)[0]).toMatchObject({
      hands: 60,
      chances: 3,
      value: 100,
      status: 'tooFew',
    });
    expect(findLeaks(report(hands(20)), file)[0]).toMatchObject({ chances: 20, status: 'high' });
  });
});

describe('all-in adjusted results', () => {
  // UTG (hero, seat 2) opens to 900, everyone folds to the BB who calls; both check the flop
  // Kh 7h 2c; on the turn 3d the BB moves all in for 29,100 and UTG calls. Pot 60,150.
  const allInTurn = (hero: string, villain: string, river: string) =>
    play(
      [r(900), f, f, f, f, c(600), k, k, { type: 'allIn', to: 29_100 } as Action, c(29_100)],
      { [UTG]: hero, [BB]: villain },
      `Kh 7h 2c 3d ${river}`,
    );
  const POT = 60_150;
  const STAKE = 30_000;

  it('all-in adjusted result uses equity at the moment of the all-in', () => {
    // Aces against a flush draw on the turn: 8 hearts left of 44 unseen cards.
    const h = allInTurn('As Ah', '9h 8h', '2s');
    const r1 = allInAdjusted(h, UTG);
    expect(r1.allIn).toBe(true);
    expect(r1.equity).toBeCloseTo(36 / 44, 12);
    expect(r1.net).toBe(POT - STAKE);
    expect(r1.adjusted).toBeCloseTo((36 / 44) * POT - STAKE, 6);
    // The other side of the same hand mirrors it.
    expect(allInAdjusted(h, BB).adjusted).toBeCloseTo((8 / 44) * POT - STAKE, 6);
  });

  it('luck-adjusted line matches a hand-worked example of 5 all-in hands', () => {
    const hands: PlayerHand[] = [
      // 1. Aces hold against the flush draw: +30,150 actual, 36/44 of the pot expected.
      { seat: UTG, history: allInTurn('As Ah', '9h 8h', '2s') },
      // 2. Aces lose to the flush: -30,000 actual, same expectation.
      { seat: UTG, history: allInTurn('As Ah', '9h 8h', '4h') },
      // 3. Hero has the draw and hits: +30,150 actual, 8/44 of the pot expected.
      { seat: UTG, history: allInTurn('9h 8h', 'As Ah', '4h') },
      // 4. Hero has the draw and misses: -30,000 actual, 8/44 expected.
      { seat: UTG, history: allInTurn('9h 8h', 'As Ah', '2s') },
      // 5. No all-in: hero opens and takes the blinds, +450 both ways.
      { seat: UTG, history: play([r(900), f, f, f, f, f]) },
    ];
    const bb = 300;
    const ev = (eq: number) => (eq * POT - STAKE) / bb;
    const expectedAdjusted = [ev(36 / 44), ev(36 / 44), ev(8 / 44), ev(8 / 44), 450 / bb];
    const expectedNet = [30_150, -30_000, 30_150, -30_000, 450].map((x) => x / bb);
    const line = luckLine(hands);
    let n = 0;
    let a = 0;
    line.forEach((p, i) => {
      n += expectedNet[i]!;
      a += expectedAdjusted[i]!;
      expect(p.netBb).toBeCloseTo(n, 9);
      expect(p.adjustedBb).toBeCloseTo(a, 9);
    });
    // Worked by hand: 2 x (36/44 + 8/44) x 60,150 - 4 x 30,000 + 450 = 750 chips = 2.5bb.
    expect(line.at(-1)!.adjustedBb).toBeCloseTo(2.5, 9);
    expect(line.at(-1)!.netBb).toBeCloseTo((2 * 30_150 - 2 * 30_000 + 450) / bb, 9);
    // A river all-in has no luck to take out.
    expect(allInAdjusted(hands[4]!.history, UTG)).toMatchObject({ allIn: false, adjusted: 450 });
  });
});

import { describe, expect, it } from 'vitest';
import { cumulative, handCounts, report, statLine, type PlayerHand } from '../src/index';
import { b, BB, BTN, c, CO, f, HJ, k, play, r, SB, UTG } from './helpers';

describe('stats definitions', () => {
  it('VPIP and PFR count voluntary money and preflop raises; the big blind checking is not VPIP', () => {
    const limped = play([c(300), f, f, f, c(150), k]);
    expect(handCounts(limped, BB)).toMatchObject({ vpip: 0, pfr: 0 });
    expect(handCounts(limped, UTG)).toMatchObject({ vpip: 1, pfr: 0 });
    expect(handCounts(limped, SB)).toMatchObject({ vpip: 1, pfr: 0 });
    const opened = play([r(750), f, f, f, f, f]);
    expect(handCounts(opened, UTG)).toMatchObject({ vpip: 1, pfr: 1 });
  });

  it('3-bet and fold to 3-bet count only real chances', () => {
    const h = play([r(750), r(2400), r(6000), f, f, f, f, f]);
    // CO faced two raises: no 3-bet chance (that was a 4-bet spot).
    expect(handCounts(h, CO)).toMatchObject({ threeBetChances: 0 });
    expect(handCounts(h, HJ)).toMatchObject({ threeBetChances: 1, threeBets: 1 });
    // UTG opened and faced two re-raises; folding counts as a fold to 3-bet.
    expect(handCounts(h, UTG)).toMatchObject({ foldToThreeBetChances: 1, foldsToThreeBet: 1 });
  });

  it('flop c-bet: preflop raiser bets the flop when first able to; chances counted correctly', () => {
    const donked = play([f, f, f, r(750), f, c(450), b(600), f]);
    // BB bet into the raiser first, so the button had no c-bet chance.
    expect(handCounts(donked, BTN)).toMatchObject({ cbetChances: 0, cbets: 0 });
    const cbet = play([f, f, f, r(750), f, c(450), k, b(600), f]);
    expect(handCounts(cbet, BTN)).toMatchObject({ cbetChances: 1, cbets: 1 });
  });

  it('fold to flop c-bet counts only when facing a c-bet', () => {
    const notCbet = play([f, f, f, r(750), f, c(450), b(600), f]);
    expect(handCounts(notCbet, BB)).toMatchObject({ foldToCbetChances: 0 });
    const cbet = play([f, f, f, r(750), f, c(450), k, b(600), f]);
    expect(handCounts(cbet, BB)).toMatchObject({ foldToCbetChances: 1, foldsToCbet: 1 });
  });

  it('went to showdown and won at showdown', () => {
    const h = play([f, f, f, f, c(150), k], { [SB]: 'AsKs', [BB]: '7h2c' }, 'Qd9c4h3sJd');
    expect(handCounts(h, SB)).toMatchObject({ sawFlop: 1, wentToShowdown: 1, wonAtShowdown: 1 });
    expect(handCounts(h, BB)).toMatchObject({ sawFlop: 1, wentToShowdown: 1, wonAtShowdown: 0 });
  });

  it('aggression factor = (bets + raises) / calls postflop; no calls shows a dash, not infinity', () => {
    const h = play([f, f, f, r(750), f, c(450), k, b(600), f]);
    const { all } = report([{ seat: BTN, history: h }]);
    expect(all.postflopAggressive).toBe(1);
    expect(statLine(all).aggression).toBeNull();
  });

  it("net result and bb/100 use each hand's own big blind", () => {
    const h300 = play([r(750), f, f, f, f, f]); // UTG +450 at 150/300 = +1.5bb
    const h100 = { ...h300, bigBlind: 100, netResult: { ...h300.netResult, [UTG]: 250 } }; // +2.5bb
    const { all } = report([
      { seat: UTG, history: h300 },
      { seat: UTG, history: h100 },
    ]);
    expect(all.net).toBe(700);
    expect(statLine(all)).toMatchObject({ netBb: 4, bbPer100: 200 });
  });

  it('replays and "Play from here" hands are left out unless the filter includes them', () => {
    const h = play([r(750), f, f, f, f, f]);
    const hands: PlayerHand[] = [
      { seat: UTG, history: h },
      { seat: UTG, history: h, practice: true },
    ];
    expect(report(hands).all.hands).toBe(1);
    expect(report(hands, true).all.hands).toBe(2);
    expect(cumulative(hands)).toEqual([{ net: 450, netBb: 1.5 }]);
  });
});

describe('rounding', () => {
  it('bb and bb/100 round half away from zero, as History and the summary do', () => {
    const t = report([]).all;
    // 20 hands, -158,985 chips at 300 a big blind: -529.95bb, -2,649.75 bb/100.
    const line = statLine({ ...t, hands: 20, net: -158_985, netBb: -158_985 / 300 });
    expect(line.netBb).toBe(-530);
    expect(line.bbPer100).toBe(-2649.8);
    expect(statLine({ ...t, hands: 20, net: 158_985, netBb: 158_985 / 300 }).bbPer100).toBe(2649.8);
  });
});

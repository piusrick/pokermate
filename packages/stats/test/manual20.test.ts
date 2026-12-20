import { describe, expect, it } from 'vitest';
import { report, statLine, type PlayerHand } from '../src/index';
import { b, BB, BTN, c, CO, f, HJ, k, play, r, SB, UTG } from './helpers';

/**
 * Twenty scripted 6-max hands at 150/300. The expected numbers below were counted by hand
 * from the scripts (see the comment on each hand), not produced by the code under test.
 */
const HANDS: PlayerHand[] = [
  // 1 UTG opens, everyone folds. VPIP, PFR. +450
  { seat: UTG, history: play([r(750), f, f, f, f, f]) },
  // 2 BTN steals, blinds fold. VPIP, PFR, steal chance + steal. +450
  { seat: BTN, history: play([f, f, f, r(750), f, f]) },
  // 3 BTN folds when folded to. Steal chance, no steal. 0
  { seat: BTN, history: play([f, f, f, f, f]) },
  // 4 HJ 3-bets UTG, UTG folds. VPIP, PFR, 3-bet chance + 3-bet. +1200
  { seat: HJ, history: play([r(750), r(2400), f, f, f, f, f]) },
  // 5 HJ flats UTG, folds to the c-bet. VPIP, 3-bet chance, saw flop, fold-to-c-bet chance + fold. -750
  { seat: HJ, history: play([r(750), c(750), f, f, f, f, b(900), f]) },
  // 6 UTG opens, folds to a 3-bet. VPIP, PFR, fold-to-3-bet chance + fold. -750
  { seat: UTG, history: play([r(750), r(2400), f, f, f, f, f]) },
  // 7 UTG opens, calls the 3-bet, check-calls the flop c-bet, checks down, wins with AA. +5850
  //   VPIP, PFR, fold-to-3-bet chance, saw flop, faced c-bet, check-raise chance, 1 postflop call, showdown won.
  {
    seat: UTG,
    history: play(
      [r(750), r(2400), f, f, f, f, c(1650), k, b(3000), c(3000)],
      { [UTG]: 'AsAd', [HJ]: 'KsKd' },
      '7c4h2d9s3c',
    ),
  },
  // 8 SB steals, BB folds. VPIP, PFR, steal chance + steal. +300
  { seat: SB, history: play([f, f, f, f, r(900), f]) },
  // 9 BB checks the limped SB pot to showdown and loses. Saw flop, showdown lost. -300
  {
    seat: BB,
    history: play([f, f, f, f, c(150), k], { [SB]: 'AsKs', [BB]: '7h2c' }, 'Qd9c4h3sJd'),
  },
  // 10 BB calls the SB raise, raises the c-bet, SB folds. VPIP, 3-bet chance, saw flop, faced c-bet, 1 aggressive. +1800
  { seat: BB, history: play([f, f, f, f, r(900), c(600), b(900), r(3000), f]) },
  // 11 CO isolates a limper, everyone folds. VPIP, PFR (no steal chance: limper in front). +750
  { seat: CO, history: play([c(300), f, r(1200), f, f, f, f]) },
  // 12 CO steals, folds to the BTN 3-bet. VPIP, PFR, steal + chance, fold-to-3-bet chance + fold. -750
  { seat: CO, history: play([f, f, r(750), r(2400), f, f, f]) },
  // 13 BTN flats UTG, bets when checked to, calls the river, wins with QQ. +4200
  //    VPIP, 3-bet chance, saw flop, 1 aggressive, 1 call, showdown won.
  {
    seat: BTN,
    history: play(
      [r(750), f, f, c(750), f, f, k, b(1000), c(1000), k, k, b(2000), c(2000)],
      { [UTG]: 'JhJd', [BTN]: 'QhQd' },
      '8c5s2h3d9c',
    ),
  },
  // 14 SB folds to the HJ open. 3-bet chance. -150
  { seat: SB, history: play([f, r(750), f, f, f, f]) },
  // 15 BB 3-bets the BTN steal, c-bets, BTN folds. VPIP, PFR, 3-bet chance + 3-bet, saw flop, c-bet chance + c-bet, 1 aggressive. +2850
  { seat: BB, history: play([f, f, f, r(750), f, r(2700), c(1950), b(3000), f]) },
  // 16 UTG limps, checks the flop, folds to a turn bet. VPIP, saw flop. -300
  { seat: UTG, history: play([c(300), f, f, f, f, k, k, k, b(600), f]) },
  // 17 HJ opens, check-raises the flop, CO folds. VPIP, PFR, saw flop, c-bet chance (no c-bet), check-raise chance + raise, 1 aggressive. +2200
  { seat: HJ, history: play([f, r(750), c(750), f, f, f, k, b(1000), r(3500), f]) },
  // 18 BTN steals, c-bets, checks the turn, folds the river. VPIP, PFR, steal + chance, saw flop, c-bet chance + c-bet, 1 aggressive. -1650
  { seat: BTN, history: play([f, f, f, r(750), f, c(450), k, b(900), c(900), k, k, b(1500), f]) },
  // 19 SB limps, calls a raise, check-folds the c-bet. VPIP, steal chance, 3-bet chance, saw flop,
  //    faced c-bet + fold, check-raise chance. -1200
  { seat: SB, history: play([f, f, f, f, c(150), r(1200), c(900), k, b(1200), f]) },
  // 20 CO steals, checks the flop, bets the turn, checks the river, wins with a pair of kings. +3150
  //    VPIP, PFR, steal + chance, saw flop, c-bet chance (no c-bet), 1 aggressive, showdown won.
  {
    seat: CO,
    history: play(
      [f, f, r(750), c(750), f, c(450), k, k, k, k, b(1500), c(1500), f, k, k],
      { [CO]: 'AhKh', [BTN]: 'QsJs', [BB]: '7d6d' },
      'Kd8c3s2h4c',
    ),
  },
];

describe('stats match a manual count of 20 hands', () => {
  it('stats match a manual count of 20 scripted hands', () => {
    const { all } = report(HANDS);
    expect(all).toMatchObject({
      hands: 20,
      vpip: 17,
      pfr: 12,
      threeBetChances: 7,
      threeBets: 2,
      foldToThreeBetChances: 3,
      foldsToThreeBet: 2,
      stealChances: 7,
      steals: 5,
      cbetChances: 4,
      cbets: 2,
      foldToCbetChances: 4,
      foldsToCbet: 2,
      checkRaiseChances: 3,
      checkRaises: 1,
      sawFlop: 11,
      wentToShowdown: 4,
      wonAtShowdown: 3,
      postflopAggressive: 6,
      postflopCalls: 2,
      net: 17_350,
    });
    const line = statLine(all);
    expect(line).toMatchObject({
      vpip: 85,
      pfr: 60,
      threeBet: 28.6,
      foldToThreeBet: 66.7,
      steal: 71.4,
      cbet: 50,
      foldToCbet: 50,
      checkRaise: 33.3,
      wentToShowdown: 36.4,
      wonAtShowdown: 75,
      aggression: 3,
      netBb: 57.8,
      bbPer100: 289.2,
    });
  });

  it('totals split by position match the per-hand flags', () => {
    const { byPosition, all } = report(HANDS);
    expect(byPosition.UTG?.hands).toBe(4);
    expect(byPosition.HJ?.hands).toBe(3);
    expect(byPosition.CO?.hands).toBe(3);
    expect(byPosition.BTN?.hands).toBe(4);
    expect(byPosition.SB?.hands).toBe(3);
    expect(byPosition.BB?.hands).toBe(3);
    expect(byPosition.UTG?.net).toBe(450 - 750 + 5850 - 300);
    const sum = Object.values(byPosition).reduce((a, t) => a + t.net, 0);
    expect(sum).toBe(all.net);
  });
});

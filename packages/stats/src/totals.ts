import type { HandHistory, Position } from '@pokermate/shared';
import { addCounts, EMPTY_COUNTS, handCounts, positionOf, type StatCounts } from './flags';

export interface Totals extends StatCounts {
  /** Net result in chips. */
  net: number;
  /** Net result in big blinds, using each hand's own big blind. */
  netBb: number;
}

export const EMPTY_TOTALS: Totals = { ...EMPTY_COUNTS, net: 0, netBb: 0 };

export interface PlayerHand {
  history: HandHistory;
  seat: number;
  /** Replays and "Play from here" hands: practice, left out unless asked for. */
  practice?: boolean;
}

export interface StatsReport {
  all: Totals;
  byPosition: Partial<Record<Position, Totals>>;
}

export function handTotals(h: PlayerHand): Totals {
  const net = h.history.netResult[h.seat] ?? 0;
  return { ...handCounts(h.history, h.seat), net, netBb: net / h.history.bigBlind };
}

function add(a: Totals, b: Totals): Totals {
  return { ...addCounts(a, b), net: a.net + b.net, netBb: a.netBb + b.netBb };
}

export function report(hands: readonly PlayerHand[], includePractice = false): StatsReport {
  const out: StatsReport = { all: EMPTY_TOTALS, byPosition: {} };
  for (const h of hands) {
    if (h.practice && !includePractice) continue;
    const t = handTotals(h);
    out.all = add(out.all, t);
    const pos = positionOf(h.history, h.seat);
    if (pos) out.byPosition[pos] = add(out.byPosition[pos] ?? EMPTY_TOTALS, t);
  }
  return out;
}

/** A percentage to one decimal place, or null when there was no chance. */
export function pct(did: number, chances: number): number | null {
  return chances === 0 ? null : Math.round((did / chances) * 1000) / 10;
}

/** One decimal place, half away from zero (-26.75 is -26.8), with a nudge against float error. */
export const round1 = (x: number) => {
  const r = Math.round(Math.abs(x) * 10 + 1e-7) / 10;
  return x < 0 ? -r : r;
};

export interface StatLine {
  hands: number;
  net: number;
  netBb: number;
  bbPer100: number | null;
  vpip: number | null;
  pfr: number | null;
  threeBet: number | null;
  foldToThreeBet: number | null;
  steal: number | null;
  cbet: number | null;
  foldToCbet: number | null;
  checkRaise: number | null;
  wentToShowdown: number | null;
  wonAtShowdown: number | null;
  /** Postflop (bets + raises) / calls; null when there were no calls. */
  aggression: number | null;
}

export function statLine(t: Totals): StatLine {
  return {
    hands: t.hands,
    net: t.net,
    netBb: round1(t.netBb),
    bbPer100: t.hands === 0 ? null : round1((t.netBb / t.hands) * 100),
    vpip: pct(t.vpip, t.hands),
    pfr: pct(t.pfr, t.hands),
    threeBet: pct(t.threeBets, t.threeBetChances),
    foldToThreeBet: pct(t.foldsToThreeBet, t.foldToThreeBetChances),
    steal: pct(t.steals, t.stealChances),
    cbet: pct(t.cbets, t.cbetChances),
    foldToCbet: pct(t.foldsToCbet, t.foldToCbetChances),
    checkRaise: pct(t.checkRaises, t.checkRaiseChances),
    wentToShowdown: pct(t.wentToShowdown, t.sawFlop),
    wonAtShowdown: pct(t.wonAtShowdown, t.wentToShowdown),
    aggression: t.postflopCalls === 0 ? null : round1(t.postflopAggressive / t.postflopCalls),
  };
}

/** Running total after each hand, for the winnings chart (practice hands left out). */
export function cumulative(hands: readonly PlayerHand[]): { net: number; netBb: number }[] {
  let net = 0;
  let netBb = 0;
  const out: { net: number; netBb: number }[] = [];
  for (const h of hands) {
    if (h.practice) continue;
    const n = h.history.netResult[h.seat] ?? 0;
    net += n;
    netBb += n / h.history.bigBlind;
    out.push({ net, netBb });
  }
  return out;
}

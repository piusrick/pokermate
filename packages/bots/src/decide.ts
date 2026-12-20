import type { Action, Card } from '@pokermate/shared';
import {
  evaluateCards,
  handCategory,
  randomInt,
  type LegalActions,
  type PlayerView,
  type Rng,
} from '@pokermate/engine';
import { monteCarloEquity, rangeCombos, type Combo } from '@pokermate/equity';
import { handPercentile, topClasses } from './handOrder';
import type { BotProfile } from './types';

/** Uniform number in [0, 1). */
export function uniform(rng: Rng): number {
  return randomInt(rng, 1_000_000) / 1_000_000;
}

export const MAX_SAMPLES = 2000;

type PositionGroup = 'early' | 'middle' | 'late' | 'smallBlind' | 'bigBlind' | 'headsUp';

export function positionGroup(view: PlayerView): PositionGroup {
  const seats = view.players.map((p) => p.seat);
  if (view.seat === view.bbSeat) return 'bigBlind';
  if (seats.length === 2) return 'headsUp';
  if (view.seat === view.sbSeat) return 'smallBlind';
  const n = 10;
  const dist = (s: number) => (s - view.bbSeat - 1 + 2 * n) % n;
  const order = seats
    .filter((s) => s !== view.sbSeat && s !== view.bbSeat)
    .sort((a, b) => dist(a) - dist(b));
  const after = order.length - 1 - order.indexOf(view.seat);
  return after <= 1 ? 'late' : after === 2 ? 'middle' : 'early';
}

interface PreflopSummary {
  raises: number;
  limpers: number;
  lastRaiser: number | null;
  raisers: Set<number>;
  callers: Set<number>;
}

export function preflopSummary(view: PlayerView): PreflopSummary {
  let level = view.bigBlind;
  const s: PreflopSummary = {
    raises: 0,
    limpers: 0,
    lastRaiser: null,
    raisers: new Set(),
    callers: new Set(),
  };
  for (const a of view.actions) {
    if (a.street !== 'preflop') continue;
    const to =
      a.action.type === 'raise' || a.action.type === 'allIn'
        ? a.action.to
        : a.action.type === 'bet'
          ? a.action.amount
          : null;
    if (to !== null && to > level) {
      s.raises++;
      level = to;
      s.lastRaiser = a.seat;
      s.raisers.add(a.seat);
    } else if (a.action.type === 'call' || a.action.type === 'allIn') {
      if (s.raises === 0) s.limpers++;
      s.callers.add(a.seat);
    }
  }
  return s;
}

/** Turn a wanted bet or raise total into a legal action. */
function aggressive(legal: LegalActions, to: number): Action {
  const range = legal.bet ?? legal.raise;
  if (range) {
    const amount = Math.min(range.max, Math.max(range.min, Math.round(to)));
    if (legal.allIn && amount >= range.max * 0.85) return { type: 'allIn', to: legal.allIn.to };
    return legal.bet ? { type: 'bet', amount } : { type: 'raise', to: amount };
  }
  if (legal.allIn && (legal.call === null || legal.allIn.to > legal.toCall))
    return { type: 'allIn', to: legal.allIn.to };
  return passive(legal);
}

function passive(legal: LegalActions): Action {
  if (legal.canCheck) return { type: 'check' };
  if (legal.call) return { type: 'call', amount: legal.call.amount };
  return { type: 'fold' };
}

function foldOrCheck(legal: LegalActions): Action {
  return legal.canCheck ? { type: 'check' } : { type: 'fold' };
}

function me(view: PlayerView) {
  return view.players.find((p) => p.seat === view.seat)!;
}

export function decidePreflop(
  view: PlayerView,
  legal: LegalActions,
  rng: Rng,
  profile: BotProfile,
): Action {
  const pre = profile.preflop;
  const hole = me(view).holeCards!;
  const p = handPercentile(hole);
  const jitter = (uniform(rng) * 2 - 1) * pre.jitter;
  const within = (x: number) => p <= x + jitter;
  const s = preflopSummary(view);
  const group = positionGroup(view);
  const bb = view.bigBlind;

  if (s.raises === 0) {
    if (legal.canCheck) {
      // Big blind (or a posted blind) with the option.
      return s.limpers > 0 && within(pre.isoRaise)
        ? aggressive(legal, (pre.openSize + 1 + s.limpers) * bb)
        : { type: 'check' };
    }
    if (s.limpers === 0) {
      const open = group === 'bigBlind' ? 0 : pre.open[group];
      if (within(open)) return aggressive(legal, pre.openSize * bb);
      if (within(open + pre.limp)) return passive(legal);
      return foldOrCheck(legal);
    }
    if (within(pre.isoRaise)) return aggressive(legal, (pre.openSize + 1 + s.limpers) * bb);
    if (within(pre.isoRaise + pre.overLimp)) return passive(legal);
    return foldOrCheck(legal);
  }

  if (s.raises === 1) {
    if (within(pre.vsRaise.threeBet)) return aggressive(legal, view.currentBet * 3);
    const call = group === 'bigBlind' ? pre.vsRaise.bigBlindCall : pre.vsRaise.call;
    if (within(pre.vsRaise.threeBet + call)) return passive(legal);
    return foldOrCheck(legal);
  }

  if (within(pre.vsThreeBet.fourBet)) return aggressive(legal, view.currentBet * 2.3);
  if (within(pre.vsThreeBet.fourBet + pre.vsThreeBet.call)) return passive(legal);
  return foldOrCheck(legal);
}

/** The range the bot gives an opponent, from what that opponent did preflop. */
export function assumedRange(view: PlayerView, seat: number, s: PreflopSummary): number {
  if (s.raisers.has(seat)) return 0.18;
  if (s.callers.has(seat)) return s.raises > 0 ? 0.35 : 0.6;
  return 1;
}

export function isWet(board: readonly Card[]): boolean {
  const suits = new Map<string, number>();
  for (const c of board) suits.set(c[1]!, (suits.get(c[1]!) ?? 0) + 1);
  if ([...suits.values()].some((n) => n >= 2)) return true;
  const order = '23456789TJQKA';
  const ranks = [...new Set(board.map((c) => order.indexOf(c[0]!)))].sort((a, b) => a - b);
  for (let i = 0; i + 2 < ranks.length; i++) if (ranks[i + 2]! - ranks[i]! <= 4) return true;
  return false;
}

/** Pair or better that uses at least one hole card. */
export function hasPairWithHole(hole: readonly [Card, Card], board: readonly Card[]): boolean {
  if (hole[0][0] === hole[1][0]) return true;
  if (board.some((b) => b[0] === hole[0][0] || b[0] === hole[1][0])) return true;
  if (board.length + 2 >= 5) return handCategory(evaluateCards([...hole, ...board])) !== 'highCard';
  return false;
}

export function estimateEquity(view: PlayerView, rng: Rng, samples: number): number {
  const hole = me(view).holeCards!;
  const s = preflopSummary(view);
  const known = [...hole, ...view.board];
  const villains = view.players
    .filter((p) => p.seat !== view.seat && !p.folded)
    .map((p) => {
      const combos = rangeCombos(topClasses(assumedRange(view, p.seat, s)), known);
      return combos.length > 0 ? combos : rangeCombos(topClasses(1), known);
    });
  return monteCarloEquity({
    hero: hole as Combo,
    villains,
    board: view.board,
    trials: Math.min(samples, MAX_SAMPLES),
    rng,
  }).equity[0]!;
}

export function decidePostflop(
  view: PlayerView,
  legal: LegalActions,
  rng: Rng,
  profile: BotProfile,
): Action {
  const post = profile.postflop;
  const self = me(view);
  const hole = self.holeCards!;
  const equity = estimateEquity(view, rng, post.samples);
  const r = uniform(rng);
  const pot = view.pot;
  const opponents = view.players.filter((p) => p.seat !== view.seat && !p.folded).length;
  const [small, large] = post.betSizes;

  if (legal.canCheck) {
    if (equity >= post.valueBet) return aggressive(legal, pot * large);
    const s = preflopSummary(view);
    const cbet = post.cbet * (isWet(view.board) ? 0.8 : 1) * (opponents > 1 ? 0.6 : 1);
    if (s.lastRaiser === view.seat && view.street === 'flop' && r < cbet)
      return aggressive(legal, pot * small);
    if (equity < 0.35 && r < post.bluff) return aggressive(legal, pot * small);
    return { type: 'check' };
  }

  const toCall = legal.toCall;
  const potOdds = toCall / (pot + toCall);
  const spr = self.stack / Math.max(1, pot);
  const canRaise =
    legal.raise !== null || (legal.allIn !== null && legal.allIn.to > view.currentBet);
  if (equity >= post.raiseEquity && canRaise) {
    if (spr < 1.5 && legal.allIn) return { type: 'allIn', to: legal.allIn.to };
    return aggressive(legal, view.currentBet + (pot + toCall) * large);
  }
  if (
    equity >= potOdds * post.callFactor ||
    (post.stickyPairs && hasPairWithHole(hole, view.board))
  ) {
    return passive(legal);
  }
  if (equity < 0.3 && r < post.bluffRaise && canRaise) {
    return aggressive(legal, view.currentBet + (pot + toCall) * small);
  }
  return { type: 'fold' };
}

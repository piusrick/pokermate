import type { Card } from '@pokermate/shared';
import {
  createDeck,
  evaluateCards,
  HAND_CATEGORIES,
  handCategory,
  type HandCategory,
  type PlayerView,
  type Rng,
} from '@pokermate/engine';
import { monteCarloEquity, type Combo } from '@pokermate/equity';
import type { OpponentRead } from './reads';

export interface PostflopFacts {
  street: 'flop' | 'turn' | 'river';
  category: HandCategory;
  /** Unseen cards that improve your hand beyond what the board alone gives everyone. */
  outs: number;
  flushDraw: boolean;
  straightDraw: 'openEnded' | 'gutshot' | null;
  pot: number;
  toCall: number;
  /** Share of the final pot you must win to call, 0 to 1 (null when nothing to call). */
  potOdds: number | null;
  /** Estimated share of the pot you win against the opponents' likely ranges, 0 to 1. */
  equity: number;
  trials: number;
  /** Effective stack (smallest of yours and the biggest opponent's) divided by the pot. */
  spr: number;
  opponents: number;
  /** Estimated chance that every opponent folds to a bet now (0 when facing a bet). */
  foldChance: number;
}

const rankOf = (c: Card) => '23456789TJQKA'.indexOf(c[0]!);
const catIndex = (c: HandCategory) => HAND_CATEGORIES.indexOf(c);

/** Category of fewer than five cards (pairs, trips and quads only), for the board on its own. */
function smallCategory(cards: readonly Card[]): number {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  const v = [...counts.values()].sort((a, b) => b - a);
  if (v[0] === 4) return catIndex('fourOfAKind');
  if (v[0] === 3) return catIndex('threeOfAKind');
  if (v[0] === 2 && v[1] === 2) return catIndex('twoPair');
  if (v[0] === 2) return catIndex('onePair');
  return 0;
}

const categoryOf = (cards: readonly Card[]) =>
  cards.length >= 5 ? catIndex(handCategory(evaluateCards(cards))) : smallCategory(cards);

/** Outs and draws for two hole cards on a flop or turn. */
export function outsAndDraws(hole: readonly [Card, Card], board: readonly Card[]) {
  if (board.length >= 5) return { outs: 0, flushDraw: false, straightDraw: null } as const;
  const now = categoryOf([...hole, ...board]);
  const seen = new Set([...hole, ...board]);
  let outs = 0;
  let flushOuts = 0;
  let straightOuts = 0;
  const holeRanks = new Set(hole.map((h) => h[0]));
  const boardRanks = new Set(board.map((b) => b[0]));
  for (const c of createDeck()) {
    if (seen.has(c)) continue;
    const next = categoryOf([...hole, ...board, c]);
    const boardOnly = categoryOf([...board, c]);
    // A second pair made by pairing the board helps everyone, so it is not an out.
    const pairsBoardOnly =
      next === catIndex('twoPair') && boardRanks.has(c[0]) && !holeRanks.has(c[0]);
    if (next > now && next > boardOnly && !pairsBoardOnly) {
      outs++;
      if (next === catIndex('flush') || next === catIndex('straightFlush')) flushOuts++;
      if (next === catIndex('straight')) straightOuts++;
    }
  }
  const flushDraw = now < catIndex('flush') && flushOuts >= 7;
  const straightDraw =
    now < catIndex('straight')
      ? straightOuts >= 7
        ? 'openEnded'
        : straightOuts >= 3
          ? 'gutshot'
          : null
      : null;
  return { outs, flushDraw, straightDraw } as const;
}

/** The facts behind a postflop suggestion. */
export function postflopFacts(
  view: PlayerView,
  reads: readonly OpponentRead[],
  trials: number,
  rng: Rng,
): PostflopFacts {
  const me = view.players.find((p) => p.seat === view.seat)!;
  const hole = me.holeCards!;
  const board = view.board;
  const toCall = view.legal?.toCall ?? 0;
  const pot = view.pot;
  const ranges = reads.map((r) => r.combos).filter((r) => r.length > 0);
  const equity = ranges.length === 0 ? 1 : equityAgainst(hole, ranges, board, trials, rng);
  const biggest = Math.max(
    0,
    ...view.players.filter((p) => p.seat !== view.seat && !p.folded).map((p) => p.stack),
  );
  const effective = Math.min(me.stack, biggest);
  const { outs, flushDraw, straightDraw } = outsAndDraws(hole, board);
  return {
    street: board.length === 3 ? 'flop' : board.length === 4 ? 'turn' : 'river',
    category: handCategory(evaluateCards([...hole, ...board])),
    outs,
    flushDraw,
    straightDraw,
    pot,
    toCall,
    potOdds: toCall > 0 ? toCall / (pot + toCall) : null,
    equity,
    trials,
    spr: pot > 0 ? effective / pot : Infinity,
    opponents: reads.length,
    foldChance: 0,
  };
}

/** Monte Carlo equity; if the ranges overlap too much to sample together, use the strongest single read. */
export function equityAgainst(
  hole: readonly [Card, Card],
  ranges: Combo[][],
  board: readonly Card[],
  trials: number,
  rng: Rng,
): number {
  try {
    return monteCarloEquity({ hero: [hole[0], hole[1]], villains: ranges, board, trials, rng })
      .equity[0]!;
  } catch {
    return Math.min(
      ...ranges.map(
        (r) =>
          monteCarloEquity({ hero: [hole[0], hole[1]], villains: [r], board, trials, rng })
            .equity[0]!,
      ),
    );
  }
}

/**
 * Chance that every opponent folds to a bet: each one's style fold rate, raised when they have
 * already checked on this street (a sign of weakness), multiplied together.
 */
export function foldChance(
  view: PlayerView,
  reads: readonly OpponentRead[],
  foldToBet: (style: string) => number,
  model: { checkedBonus: number; maxFold: number },
): number {
  if ((view.legal?.toCall ?? 0) > 0 || reads.length === 0) return 0;
  const street = view.board.length === 3 ? 'flop' : view.board.length === 4 ? 'turn' : 'river';
  let all = 1;
  for (const r of reads) {
    const checked = view.actions.some(
      (a) => a.street === street && a.seat === r.seat && a.action.type === 'check',
    );
    all *= Math.min(model.maxFold, foldToBet(r.style) + (checked ? model.checkedBonus : 0));
  }
  return all;
}

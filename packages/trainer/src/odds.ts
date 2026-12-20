import type { Card } from '@pokermate/shared';
import { createDeck, evaluateCards, HAND_CATEGORIES, handCategory } from '@pokermate/engine';
import { classCombos, exactEquity, type Combo } from '@pokermate/equity';
import { combosLeft, type HandClass } from './ranges';
import type { Rng } from './preflopDrill';

/** The odds and equity drills (docs/SPEC.md F5). */
export const ODDS_DRILLS = ['outs', 'potOdds', 'equity', 'rule24', 'combos'] as const;
export type OddsDrill = (typeof ODDS_DRILLS)[number];

const RANKS = '23456789TJQKA';
const rankOf = (c: Card) => RANKS.indexOf(c[0]!);
const cat = (name: (typeof HAND_CATEGORIES)[number]) => HAND_CATEGORIES.indexOf(name);

/** Category index of any 4 to 7 cards (fewer than five: pairs, trips and quads only). */
function categoryOf(cards: readonly Card[]): number {
  if (cards.length >= 5) return HAND_CATEGORIES.indexOf(handCategory(evaluateCards(cards)));
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  const v = [...counts.values()].sort((a, b) => b - a);
  if (v[0] === 4) return cat('fourOfAKind');
  if (v[0] === 3) return cat('threeOfAKind');
  if (v[0] === 2 && v[1] === 2) return cat('twoPair');
  return v[0] === 2 ? cat('onePair') : 0;
}

const suitCounts = (cards: readonly Card[]) => {
  const m = new Map<string, number>();
  for (const c of cards) m.set(c[1]!, (m.get(c[1]!) ?? 0) + 1);
  return m;
};

export interface OutsResult {
  /** Cards that make you two pair or better, improve your hand and use a hole card. */
  outs: Card[];
  /** The outs that do not also help a likely better hand (see `cleanOuts`). */
  clean: Card[];
}

/**
 * Outs on the flop or turn. An out makes your hand two pair or better, better than now and better
 * than the board alone gives everyone. A clean out also must not:
 * - pair the board when it gives you a straight or flush (a full house beats it), or
 * - put a third card of one suit on the board when it gives you a straight (a flush beats it).
 * Overcards that only make one pair are not counted.
 */
export function countOuts(hole: readonly [Card, Card], board: readonly Card[]): OutsResult {
  const seen = new Set([...hole, ...board]);
  const now = categoryOf([...hole, ...board]);
  const outs: Card[] = [];
  const clean: Card[] = [];
  for (const c of createDeck()) {
    if (seen.has(c)) continue;
    const next = categoryOf([...hole, ...board, c]);
    if (next <= now || next < cat('twoPair') || next <= categoryOf([...board, c])) continue;
    outs.push(c);
    const pairsBoard = board.some((b) => b[0] === c[0]);
    const flushBoard = (suitCounts([...board, c]).get(c[1]!) ?? 0) >= 3;
    const madeStraightOrFlush = next === cat('straight') || next === cat('flush');
    if (madeStraightOrFlush && pairsBoard) continue;
    if (next === cat('straight') && flushBoard) continue;
    clean.push(c);
  }
  return { outs, clean };
}

/** Equity needed to call: call / (pot before the call, including the bet + the call), in %. */
export const potOddsPercent = (potWithBet: number, call: number) =>
  (call / (potWithBet + call)) * 100;

/** Chance of hitting at least one of `outs` with `cardsToCome` cards from `unseen` cards, in %. */
export function hitChance(outs: number, unseen: number, cardsToCome: 1 | 2): number {
  const miss =
    cardsToCome === 1
      ? (unseen - outs) / unseen
      : ((unseen - outs) * (unseen - outs - 1)) / (unseen * (unseen - 1));
  return (1 - miss) * 100;
}

/** Exact equity (%) of a hand against one hand or a range (each villain combo weighted equally). */
export function exactEquityVs(
  hero: readonly [Card, Card],
  villain: readonly Combo[],
  board: readonly Card[],
): number {
  const dead = new Set([...hero, ...board]);
  const combos = villain.filter(([a, b]) => !dead.has(a) && !dead.has(b));
  if (!combos.length) throw new RangeError('No villain combos left after card removal');
  let total = 0;
  for (const v of combos) total += exactEquity([hero as Combo, v], board).equity[0]!;
  return (total / combos.length) * 100;
}

export type OddsQuestion =
  | { drill: 'outs'; hero: [Card, Card]; board: Card[] }
  | { drill: 'potOdds'; pot: number; bet: number }
  | {
      drill: 'equity';
      hero: [Card, Card];
      board: Card[];
      /** One hand, or a named range from data. */
      villain: { hand: [Card, Card] } | { rangeId: string; classes: HandClass[] };
    }
  | { drill: 'rule24'; outs: number; street: 'flop' | 'turn' }
  | { drill: 'combos'; hand: HandClass; board: Card[] };

export interface OddsGrade {
  correct: boolean;
  /** The exact answer (outs, percent or combos). */
  expected: number;
  /** How far off an answer may be and still count. */
  tolerance: number;
  /** Rule of 2 and 4: the shortcut figure; exact is `expected`. */
  shortcut?: number;
}

/** Points either side that still count, per drill (equity uses the spec's 5 points). */
export const ODDS_TOLERANCE: Record<OddsDrill, number> = {
  outs: 0,
  potOdds: 2,
  equity: 5,
  rule24: 2,
  combos: 0,
};

/** The right answer to a question. */
export function oddsAnswer(q: OddsQuestion): { expected: number; shortcut?: number } {
  switch (q.drill) {
    case 'outs':
      return { expected: countOuts(q.hero, q.board).clean.length };
    case 'potOdds':
      return { expected: potOddsPercent(q.pot, q.bet) };
    case 'equity': {
      const v =
        'hand' in q.villain ? [q.villain.hand as Combo] : q.villain.classes.flatMap(classCombos);
      return { expected: exactEquityVs(q.hero, v, q.board) };
    }
    case 'rule24': {
      const flop = q.street === 'flop';
      return {
        expected: hitChance(q.outs, flop ? 47 : 46, flop ? 2 : 1),
        shortcut: q.outs * (flop ? 4 : 2),
      };
    }
    case 'combos':
      return { expected: combosLeftAny(q.hand, q.board) };
  }
}

/** Combos left of "AK" (suited and offsuit), "AKs", "AKo" or a pair, after the board's cards. */
export function combosLeftAny(hand: string, dead: readonly Card[]): number {
  if (hand.length === 2 && hand[0] !== hand[1])
    return combosLeft(`${hand}s`, dead) + combosLeft(`${hand}o`, dead);
  return combosLeft(hand, dead);
}

export function gradeOdds(q: OddsQuestion, answer: number | null): OddsGrade {
  const { expected, shortcut } = oddsAnswer(q);
  const tolerance = ODDS_TOLERANCE[q.drill];
  const near = (x: number) => answer !== null && Math.abs(answer - x) <= tolerance + 1e-9;
  return {
    correct: near(expected) || (shortcut !== undefined && near(shortcut)),
    expected,
    tolerance,
    ...(shortcut !== undefined ? { shortcut } : {}),
  };
}

function shuffled(rng: Rng): Card[] {
  const d = createDeck();
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [d[i], d[j]] = [d[j]!, d[i]!];
  }
  return d;
}

const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)]!;

/** A flop or turn where the hero has a real draw (4 to 15 clean outs, no made two pair yet). */
function drawSpot(rng: Rng): { hero: [Card, Card]; board: Card[]; outs: number } {
  for (;;) {
    const d = shuffled(rng);
    const hero: [Card, Card] = [d[0]!, d[1]!];
    const board = d.slice(2, rng() < 0.6 ? 5 : 6);
    if (categoryOf([...hero, ...board]) > cat('onePair')) continue;
    const n = countOuts(hero, board).clean.length;
    if (n >= 4 && n <= 15) return { hero, board, outs: n };
  }
}

export interface EquityRange {
  id: string;
  classes: HandClass[];
}

/** A new question for a drill. Equity questions against a range pick one of `ranges`. */
export function oddsQuestion(
  drill: OddsDrill,
  rng: Rng,
  ranges: readonly EquityRange[] = [],
): OddsQuestion {
  switch (drill) {
    case 'outs': {
      const { hero, board } = drawSpot(rng);
      return { drill, hero, board };
    }
    case 'potOdds': {
      // Chips at 150/300 blinds, like the bot table; bets from a quarter pot to twice the pot.
      const before = 300 * (2 + Math.floor(rng() * 40));
      const frac = pick([0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2], rng);
      const bet = Math.max(150, Math.round((before * frac) / 150) * 150);
      return { drill, pot: before + bet, bet };
    }
    case 'equity': {
      const d = shuffled(rng);
      const hero: [Card, Card] = [d[0]!, d[1]!];
      const board = d.slice(4, rng() < 0.6 ? 7 : 8);
      const range = ranges.length && rng() < 0.5 ? pick(ranges, rng) : null;
      if (range) {
        const dead = new Set([...hero, ...board]);
        const left = range.classes
          .flatMap(classCombos)
          .some(([a, b]) => !dead.has(a) && !dead.has(b));
        if (left)
          return { drill, hero, board, villain: { rangeId: range.id, classes: range.classes } };
      }
      return { drill, hero, board, villain: { hand: [d[2]!, d[3]!] } };
    }
    case 'rule24': {
      const { outs, board } = drawSpot(rng);
      return { drill, outs, street: board.length === 3 ? 'flop' : 'turn' };
    }
    case 'combos': {
      const d = shuffled(rng);
      const board = d.slice(0, 3);
      // Usually ask about a hand that shares a rank with the board, so card removal matters.
      const onBoard = board.map((c) => c[0]!);
      const r1 = rng() < 0.7 ? pick(onBoard, rng) : pick([...RANKS], rng);
      const r2 =
        rng() < 0.4
          ? r1
          : pick(
              [...RANKS].filter((r) => r !== r1),
              rng,
            );
      const [hi, lo] = RANKS.indexOf(r1) >= RANKS.indexOf(r2) ? [r1, r2] : [r2, r1];
      const hand = hi === lo ? `${hi}${lo}` : `${hi}${lo}${pick(['', 's', 'o'], rng)}`;
      return { drill, hand, board };
    }
  }
}

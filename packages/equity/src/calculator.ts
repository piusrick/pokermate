import type { Card } from '@pokermate/shared';
import { cardToIndex, evaluate, randomInt, type Rng } from '@pokermate/engine';
import type { Combo } from './combos';

/**
 * The equity calculator (docs/SPEC.md F8): any mix of known hands and weighted ranges,
 * with an optional board and dead cards. Exact when the work is small enough, otherwise
 * Monte Carlo in batches so a worker can report progress and be cancelled.
 */
export interface WeightedCombo {
  combo: Combo;
  /** 0 < weight <= 1, from the range text ("KQo:0.5"). */
  weight: number;
}

/** One player: a known hand is a single combo with weight 1. */
export interface CalcPlayer {
  combos: readonly WeightedCombo[];
}

export interface CalcRequest {
  players: readonly CalcPlayer[];
  board: readonly Card[];
  dead: readonly Card[];
}

export type CalcProblem =
  'tooFewPlayers' | 'tooManyPlayers' | 'boardSize' | 'duplicateCard' | 'emptyRange' | 'noDeal';

/** Most boards x combo pairs worked through exactly (about a second in a worker). */
export const EXACT_LIMIT = 2_000_000;
export const MAX_PLAYERS = 6;

/** Running totals; Monte Carlo batches add to the same tally. */
export interface Tally {
  shares: number[];
  /** Sum of weights (exact) or number of trials (Monte Carlo). */
  total: number;
  samples: number;
}

export function newTally(players: number): Tally {
  return { shares: new Array<number>(players).fill(0), total: 0, samples: 0 };
}

export function tallyEquity(t: Tally): number[] {
  return t.shares.map((s) => (t.total ? s / t.total : 0));
}

interface Prepared {
  players: { combo: number[]; weight: number }[][];
  board: number[];
  fixed: number[];
}

function prepare(req: CalcRequest): Prepared {
  const board = req.board.map(cardToIndex);
  const fixed = [...board, ...req.dead.map(cardToIndex)];
  const blocked = new Set(fixed);
  const players = req.players.map((p) =>
    p.combos
      .filter((c) => c.weight > 0)
      .map((c) => ({ combo: c.combo.map(cardToIndex), weight: c.weight }))
      .filter(({ combo }) => !blocked.has(combo[0]!) && !blocked.has(combo[1]!)),
  );
  return { players, board, fixed };
}

/** Explain what is wrong with a request before running it; null when it can run. */
export function checkCalc(req: CalcRequest): CalcProblem | null {
  if (req.players.length < 2) return 'tooFewPlayers';
  if (req.players.length > MAX_PLAYERS) return 'tooManyPlayers';
  if (![0, 3, 4, 5].includes(req.board.length)) return 'boardSize';
  const fixed = [...req.board, ...req.dead];
  const known = req.players.filter((p) => p.combos.length === 1).flatMap((p) => p.combos[0]!.combo);
  const all = [...fixed, ...known];
  if (new Set(all).size !== all.length) return 'duplicateCard';
  const p = prepare(req);
  if (p.players.some((list) => list.length === 0)) return 'emptyRange';
  // At least one deal with no shared cards must exist.
  if (!findDeal(p.players, new Set(p.fixed), 0)) return 'noDeal';
  return null;
}

function findDeal(players: Prepared['players'], used: Set<number>, i: number): boolean {
  if (i === players.length) return true;
  for (const { combo } of players[i]!) {
    if (used.has(combo[0]!) || used.has(combo[1]!)) continue;
    used.add(combo[0]!).add(combo[1]!);
    const ok = findDeal(players, used, i + 1);
    used.delete(combo[0]!);
    used.delete(combo[1]!);
    if (ok) return true;
  }
  return false;
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}

/** How much exact work a request needs, and whether it is under the exact limit. */
export function planCalc(req: CalcRequest, limit = EXACT_LIMIT): { exact: boolean; work: number } {
  const p = prepare(req);
  const combos = p.players.reduce((n, list) => n * list.length, 1);
  const cardsLeft = 52 - p.fixed.length - 2 * p.players.length;
  const work = combos * choose(cardsLeft, 5 - p.board.length);
  return { exact: work <= limit, work };
}

function score(hands: number[][], board: number[], weight: number, t: Tally): void {
  let best = -1;
  let winners = 0;
  const scores = hands.map((h) => evaluate([...h, ...board]));
  for (const s of scores) {
    if (s > best) {
      best = s;
      winners = 1;
    } else if (s === best) winners++;
  }
  for (let i = 0; i < scores.length; i++) if (scores[i] === best) t.shares[i]! += weight / winners;
  t.total += weight;
  t.samples++;
}

/** Exact equity: every combination of combos with no shared cards, times every run-out. */
export function exactCalc(req: CalcRequest): Tally {
  const p = prepare(req);
  const t = newTally(p.players.length);
  const used = new Uint8Array(52);
  for (const c of p.fixed) used[c] = 1;
  const hands: number[][] = [];
  const need = 5 - p.board.length;
  const runouts = (w: number) => {
    const deck: number[] = [];
    for (let c = 0; c < 52; c++) if (!used[c]) deck.push(c);
    const pick: number[] = [];
    const walk = (start: number) => {
      if (pick.length === need) {
        score(hands, [...p.board, ...pick], w, t);
        return;
      }
      for (let i = start; i <= deck.length - (need - pick.length); i++) {
        pick.push(deck[i]!);
        walk(i + 1);
        pick.pop();
      }
    };
    walk(0);
  };
  const deal = (i: number, w: number) => {
    if (i === p.players.length) {
      runouts(w);
      return;
    }
    for (const { combo, weight } of p.players[i]!) {
      if (used[combo[0]!] || used[combo[1]!]) continue;
      used[combo[0]!] = 1;
      used[combo[1]!] = 1;
      hands.push(combo);
      deal(i + 1, w * weight);
      hands.pop();
      used[combo[0]!] = 0;
      used[combo[1]!] = 0;
    }
  };
  deal(0, 1);
  return t;
}

/**
 * Add `trials` Monte Carlo trials to a tally. Each player's combo is drawn by weight
 * (a draw is kept with probability equal to its weight); deals that share a card are redrawn.
 */
export function sampleCalc(req: CalcRequest, trials: number, rng: Rng, t?: Tally): Tally {
  const p = prepare(req);
  const tally = t ?? newTally(p.players.length);
  const used = new Uint8Array(52);
  let done = 0;
  let attempts = 0;
  const uniform = () => rng.nextUint32() / 2 ** 32;
  while (done < trials) {
    if (++attempts > trials * 200 + 1000) throw new RangeError('noDeal');
    used.fill(0);
    for (const c of p.fixed) used[c] = 1;
    const hands: number[][] = [];
    let clash = false;
    for (const list of p.players) {
      const { combo, weight } = list[randomInt(rng, list.length)]!;
      if (weight < 1 && uniform() >= weight) {
        clash = true;
        break;
      }
      if (used[combo[0]!] || used[combo[1]!]) {
        clash = true;
        break;
      }
      used[combo[0]!] = 1;
      used[combo[1]!] = 1;
      hands.push(combo);
    }
    if (clash) continue;
    const full = [...p.board];
    while (full.length < 5) {
      const c = randomInt(rng, 52);
      if (!used[c]) {
        used[c] = 1;
        full.push(c);
      }
    }
    score(hands, full, 1, tally);
    done++;
  }
  return tally;
}

import type { Card } from '@pokermate/shared';
import { cardToIndex, evaluate, randomInt, type Rng } from '@pokermate/engine';
import type { Combo } from './combos';

export interface EquityResult {
  /** Win share per hand, 0 to 1 (ties split). Sums to 1. */
  equity: number[];
  /** Boards checked (exact) or trials run (Monte Carlo). */
  samples: number;
  exact: boolean;
}

function remaining(used: readonly number[]): number[] {
  const set = new Set(used);
  const out: number[] = [];
  for (let i = 0; i < 52; i++) if (!set.has(i)) out.push(i);
  return out;
}

function checkUnique(cards: readonly number[]): void {
  if (new Set(cards).size !== cards.length) throw new RangeError('The same card appears twice');
}

/** Add one board's result to the tallies. */
function score(hands: number[][], board: number[], shares: number[]): void {
  let best = -1;
  let winners = 0;
  const scores = hands.map((h) => evaluate([...h, ...board]));
  for (const s of scores) {
    if (s > best) {
      best = s;
      winners = 1;
    } else if (s === best) winners++;
  }
  for (let i = 0; i < scores.length; i++) if (scores[i] === best) shares[i]! += 1 / winners;
}

/** Exact equity of known hands by enumerating every way to complete the board. */
export function exactEquity(
  hands: readonly Combo[],
  board: readonly Card[] = [],
  dead: readonly Card[] = [],
): EquityResult {
  const h = hands.map((c) => c.map(cardToIndex));
  const b = board.map(cardToIndex);
  const used = [...h.flat(), ...b, ...dead.map(cardToIndex)];
  checkUnique(used);
  const deck = remaining(used);
  const need = 5 - b.length;
  const shares = new Array<number>(hands.length).fill(0);
  let samples = 0;
  const pick: number[] = [];
  const walk = (start: number) => {
    if (pick.length === need) {
      score(h, [...b, ...pick], shares);
      samples++;
      return;
    }
    for (let i = start; i <= deck.length - (need - pick.length); i++) {
      pick.push(deck[i]!);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return { equity: shares.map((s) => s / samples), samples, exact: true };
}

export interface MonteCarloOptions {
  hero: Combo;
  /** One range per opponent. Each must leave at least one combo after card removal. */
  villains: readonly (readonly Combo[])[];
  board?: readonly Card[];
  dead?: readonly Card[];
  trials: number;
  rng: Rng;
}

/** Monte Carlo equity of a hand against one or more ranges. Returns hero's share in equity[0]. */
export function monteCarloEquity(o: MonteCarloOptions): EquityResult {
  const hero = o.hero.map(cardToIndex);
  const board = (o.board ?? []).map(cardToIndex);
  const fixed = [...hero, ...board, ...(o.dead ?? []).map(cardToIndex)];
  checkUnique(fixed);
  const fixedSet = new Set(fixed);
  const ranges = o.villains.map((r) =>
    r.map((c) => c.map(cardToIndex)).filter(([a, b]) => !fixedSet.has(a!) && !fixedSet.has(b!)),
  );
  if (ranges.some((r) => r.length === 0)) throw new RangeError('A range has no combos left');
  const shares = new Array<number>(ranges.length + 1).fill(0);
  let trials = 0;
  let attempts = 0;
  const used = new Uint8Array(52);
  while (trials < o.trials) {
    if (++attempts > o.trials * 50) throw new RangeError('Ranges clash too often to sample');
    used.fill(0);
    for (const c of fixed) used[c] = 1;
    const hands: number[][] = [hero];
    let clash = false;
    for (const r of ranges) {
      const combo = r[randomInt(o.rng, r.length)]!;
      if (used[combo[0]!] || used[combo[1]!]) {
        clash = true;
        break;
      }
      used[combo[0]!] = 1;
      used[combo[1]!] = 1;
      hands.push(combo);
    }
    if (clash) continue;
    const full = [...board];
    while (full.length < 5) {
      const c = randomInt(o.rng, 52);
      if (!used[c]) {
        used[c] = 1;
        full.push(c);
      }
    }
    score(hands, full, shares);
    trials++;
  }
  return { equity: shares.map((s) => s / trials), samples: trials, exact: false };
}

import order from '../../../data/bots/preflop-order.json';
import { classCombos, comboClass } from '@pokermate/equity';
import type { Card } from '@pokermate/shared';

const HANDS: readonly string[] = order.hands;

/** Cumulative share of all 1,326 combos up to and including each class: 0 (best) to 1 (worst). */
const PERCENTILE = new Map<string, number>();
let running = 0;
for (const h of HANDS) {
  running += classCombos(h).length;
  PERCENTILE.set(h, running / 1326);
}

/** Strength percentile of two hole cards: a smaller number is a stronger hand. AA is about 0.005. */
export function handPercentile(hole: readonly [Card, Card]): number {
  return PERCENTILE.get(comboClass(hole)) ?? 1;
}

/** The strongest hand classes making up the top `fraction` of all combos. */
export function topClasses(fraction: number): string[] {
  const out: string[] = [];
  for (const h of HANDS) {
    out.push(h);
    if (PERCENTILE.get(h)! >= fraction) break;
  }
  return out;
}

import type { Card, HandHistory } from '@pokermate/shared';

/**
 * A room hand as one player may keep it: their own cards and cards shown at showdown, never
 * other players' mucked or unseen cards, and no deck order.
 */
export function historyForSeat(history: HandHistory, seat: number): HandHistory {
  const shown = new Set(history.showdown?.shown ?? []);
  const holeCards: Record<number, [Card, Card]> = {};
  for (const [s, cards] of Object.entries(history.holeCards)) {
    const n = Number(s);
    if (n === seat || shown.has(n)) holeCards[n] = [cards[0], cards[1]];
  }
  return { ...history, seed: '', burns: [], holeCards };
}

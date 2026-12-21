import type { Card } from '@pokermate/shared';
import { createDeck } from './cards';
import type { HandConfig } from './types';

/**
 * A deck that deals the chosen hole cards and board (for the spot analyser and tests).
 * Cards not asked for come from a fixed order, so the same request always gives the same deck.
 * The deal goes clockwise from the left of the button, two rounds, then flop, turn and river,
 * with a burn card before each street when the table burns.
 */
export function arrangeDeck(
  config: HandConfig,
  holes: Readonly<Record<number, readonly Card[]>>,
  board: readonly Card[] = [],
): Card[] {
  const wanted = [...Object.values(holes).flat(), ...board];
  if (new Set(wanted).size !== wanted.length)
    throw new RangeError('The same card is asked for twice');
  const used = new Set(wanted);
  const spare = createDeck().filter((c) => !used.has(c));
  const take = () => spare.shift()!;
  const n = config.tableSize;
  const order = config.seats
    .map((s) => s.seat)
    .sort((a, b) => ((a - config.buttonSeat - 1 + n) % n) - ((b - config.buttonSeat - 1 + n) % n));
  const deck: Card[] = [];
  for (let round = 0; round < 2; round++) {
    for (const seat of order) deck.push(holes[seat]?.[round] ?? take());
  }
  let b = 0;
  for (const size of [3, 1, 1]) {
    if (config.burns === true) deck.push(take());
    for (let i = 0; i < size; i++) deck.push(board[b++] ?? take());
  }
  while (spare.length) deck.push(take());
  return deck;
}

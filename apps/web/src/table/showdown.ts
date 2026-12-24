import type { TFunction } from 'i18next';
import type { Card } from '@pokermate/shared';
import { describeHand, type HandCategory, type PlayerView } from '@pokermate/engine';

export interface ShownHand {
  category: HandCategory;
  /** The best five cards, most important first. */
  cards: Card[];
}

/**
 * At a showdown: the hand each player showed, and the cards that make the winning hand. Built only
 * from the player's own view, so it can never name a hand that was not shown. Null when the hand
 * is still running or ended without a showdown, and when it was run more than once: each board has
 * its own winner then, shown beside it by RunBoards.
 */
export function showdownHands(
  view: PlayerView,
): { hands: Record<number, ShownHand>; winning: Set<Card> } | null {
  if (!view.result?.showdown || view.result.boards || view.board.length < 5) return null;
  const hands: Record<number, ShownHand> = {};
  for (const p of view.players) {
    if (p.folded || !p.holeCards) continue;
    const { category, cards } = describeHand([...p.holeCards, ...view.board]);
    hands[p.seat] = { category, cards };
  }
  // The main pot decides which cards stand out; side pots can go to a weaker hand.
  const winners = view.result.pots[0]?.winners ?? [];
  return { hands, winning: new Set(winners.flatMap((s) => hands[s]?.cards ?? [])) };
}

const rank = (card: Card) => (card[0] === 'T' ? '10' : card[0]!);

/** "Flush, A high", "Full house, A over 8"; `short` leaves the ranks out (phones). */
export function handLabel(t: TFunction, hand: ShownHand, short = false): string {
  const { category, cards } = hand;
  const a = rank(cards[0]!);
  if (category === 'straightFlush' && a === 'A') return t('table.handName.royalFlush');
  if (short) return t(`table.handName.${category}`);
  const b = rank(cards[category === 'fullHouse' ? 3 : 2]!);
  return t(`table.handDetail.${category}`, { a, b });
}

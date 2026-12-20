import type { PlayerHand } from '@pokermate/stats';
import type { StoredHand } from '../game/summary';

/** Stored hands as the stats package reads them (practice hands marked). */
export function toPlayerHands(hands: readonly StoredHand[]): PlayerHand[] {
  return hands.map((h) => ({ history: h, seat: h.heroSeat, practice: h.isReplay }));
}

import type { Card, HandHistory, Street } from '@pokermate/shared';
import { exactEquity, type Combo } from '@pokermate/equity';
import type { PlayerHand } from './totals';

const BOARD_AT: Partial<Record<Street, number>> = { preflop: 0, flop: 3, turn: 4 };

export interface AllInResult {
  /** True when the money went in before the river and the hand was shown down. */
  allIn: boolean;
  /** What the player actually won or lost, in chips. */
  net: number;
  /** The result with luck taken out: each pot shared by equity at the moment of the all-in. */
  adjusted: number;
  /** The player's equity in the main pot at the all-in (null when not an all-in hand). */
  equity: number | null;
}

/**
 * All-in adjusted (luck-adjusted) result for one hand. When betting ended before the river and
 * the hand went to showdown, the player's share of each pot is replaced by their equity among
 * that pot's players, from the board as it was when the last chips went in.
 */
export function allInAdjusted(h: HandHistory, seat: number): AllInResult {
  const net = h.netResult[seat] ?? 0;
  const none: AllInResult = { allIn: false, net, adjusted: net, equity: null };
  const last = h.actions.at(-1);
  if (!h.showdown || !last) return none;
  const boardCount = BOARD_AT[last.street];
  if (boardCount === undefined) return none;
  const contested = h.pots.filter(
    (p) => p.eligibleSeats.includes(seat) && p.eligibleSeats.length > 1,
  );
  if (!contested.length) return none;
  const board = h.board.slice(0, boardCount) as Card[];
  let actual = 0;
  let expected = 0;
  let mainEquity: number | null = null;
  for (const pot of contested) {
    const seats = pot.eligibleSeats;
    const hands = seats.map((s) => h.holeCards[s]);
    if (hands.some((x) => !x)) return none;
    const eq = exactEquity(hands as Combo[], board).equity;
    const mine = eq[seats.indexOf(seat)]!;
    mainEquity ??= mine;
    expected += mine * pot.amount;
    if (pot.winners.includes(seat)) actual += pot.amount / pot.winners.length;
  }
  return { allIn: true, net, adjusted: net - actual + expected, equity: mainEquity };
}

export interface LuckLine {
  /** Running actual and all-in adjusted results, in chips. */
  net: number;
  adjusted: number;
  /** Running actual result, in big blinds, after each hand. */
  netBb: number;
  /** Running all-in adjusted result, in big blinds. */
  adjustedBb: number;
}

/** Running actual and luck-adjusted lines for the winnings chart (practice hands left out). */
export function luckLine(hands: readonly PlayerHand[]): LuckLine[] {
  let net = 0;
  let adj = 0;
  let netChips = 0;
  let adjChips = 0;
  const out: LuckLine[] = [];
  for (const h of hands) {
    if (h.practice) continue;
    const r = allInAdjusted(h.history, h.seat);
    net += r.net / h.history.bigBlind;
    adj += r.adjusted / h.history.bigBlind;
    netChips += r.net;
    adjChips += r.adjusted;
    out.push({ net: netChips, adjusted: adjChips, netBb: net, adjustedBb: adj });
  }
  return out;
}

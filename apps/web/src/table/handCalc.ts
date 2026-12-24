import { DEFAULT_DATA, readOpponent } from '@pokermate/coach';
import type { PlayerView } from '@pokermate/engine';
import { MAX_PLAYERS, type CalcRequest, type Combo } from '@pokermate/equity';

export interface CalcOpponent {
  seat: number;
  /** The hands this player may hold, read from their actions and style. */
  combos: Combo[];
  /** Share of all starting hands, 0 to 1. */
  width: number;
}

export interface HandCalc {
  hero: Combo;
  opponents: CalcOpponent[];
  /** Seats counted unless the player chooses otherwise. */
  defaults: number[];
}

export const MAX_OPPONENTS = MAX_PLAYERS - 1;

/**
 * What the calculator at the table works from: the player's own cards, the board and each
 * opponent's likely hands, the same reading the coach uses. It takes a `PlayerView`, so other
 * players' real cards are never in reach. Null when there is nothing to work out.
 */
export function handCalc(view: PlayerView, styles: Record<number, string>): HandCalc | null {
  const me = view.players.find((p) => p.seat === view.seat);
  if (view.status !== 'betting' || !me?.holeCards || me.folded) return null;
  const live = view.players.filter((p) => p.seat !== view.seat && !p.folded);
  const opponents = live.map(({ seat }) => {
    const read = readOpponent(view, seat, styles[seat] ?? DEFAULT_DATA.reads.default, DEFAULT_DATA);
    return { seat, combos: read.combos, width: read.width };
  });
  // Before the flop, players still to act may well fold, so only those already in count.
  const inPot = live.filter(
    (p) => view.board.length > 0 || view.actions.some((a) => a.seat === p.seat),
  );
  const first = inPot.length ? inPot : live.filter((p) => p.seat === view.bbSeat);
  const chosen = first.length ? first : live.slice(0, 1);
  return {
    hero: me.holeCards,
    opponents,
    defaults: chosen.slice(0, MAX_OPPONENTS).map((p) => p.seat),
  };
}

export function calcRequest(
  calc: HandCalc,
  seats: readonly number[],
  board: PlayerView['board'],
): CalcRequest {
  return {
    players: [
      { combos: [{ combo: calc.hero, weight: 1 }] },
      ...calc.opponents
        .filter((o) => seats.includes(o.seat))
        .map((o) => ({ combos: o.combos.map((combo) => ({ combo, weight: 1 })) })),
    ],
    board: [...board],
    dead: [],
  };
}

/** The share of the pot the player must win for a call to break even; null with nothing to call. */
export function neededToCall(view: PlayerView): number | null {
  const call = view.legal?.call?.amount;
  return call ? call / (view.pot + call) : null;
}

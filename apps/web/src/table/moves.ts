import type { PlayerView } from '@pokermate/engine';

/** Everything that should travel across the table to reach the position now shown. */
export interface TableMoves {
  /** Seat whose cards are thrown in, if the latest action was a fold. */
  muck: number | null;
  /** Seats whose bets are pulled into the pot, because the betting round has just closed. */
  collect: number[];
  /** Seats the pot is pushed to at the end of the hand. */
  pay: number[];
}

/** Worked out from the view alone, so the bot table and private rooms move the same way. */
export function tableMoves(view: PlayerView): TableMoves {
  const last = view.actions[view.actions.length - 1];
  const complete = view.status === 'complete';
  const street = last?.street ?? 'preflop';
  const collect = new Set<number>();
  if (complete || (last && last.street !== view.street)) {
    if (street === 'preflop') view.posts.forEach((p) => collect.add(p.seat));
    for (const a of view.actions)
      if (a.street === street && a.action.type !== 'fold' && a.action.type !== 'check')
        collect.add(a.seat);
  }
  return {
    muck: last?.action.type === 'fold' ? last.seat : null,
    collect: [...collect],
    pay: [...new Set(view.result?.pots.flatMap((p) => p.winners) ?? [])],
  };
}

/** Delay before board card `i` turns over: cards dealt together come out one after another. */
export function boardDelay(view: PlayerView, i: number): number {
  const last = view.actions[view.actions.length - 1]?.street;
  const together =
    view.board.length > 3 && view.status === 'complete'
      ? last === 'flop'
        ? 3
        : last === 'turn'
          ? 4
          : last === 'river'
            ? 5
            : 0
      : 0;
  return i >= together && (i < 3 || view.status === 'complete') ? (i - together) * 90 : 0;
}

/**
 * When each seat's two cards leave the dealer: one card each, clockwise from the small blind,
 * twice round. A full table is dealt faster so that nobody waits more than about half a second.
 */
export function dealDelays(view: PlayerView): Record<number, [number, number]> {
  const seats = view.players.map((p) => p.seat).sort((a, b) => a - b);
  const n = seats.length;
  const from = Math.max(0, seats.indexOf(view.sbSeat));
  const gap = Math.min(50, 500 / (2 * n));
  return Object.fromEntries(
    seats.map((seat, i) => {
      const turn = (i - from + n) % n;
      return [seat, [Math.round(turn * gap), Math.round((turn + n) * gap)]];
    }),
  );
}

import { chartPosition, spotKey } from '@pokermate/coach';
import { positions, type PlayerView } from '@pokermate/engine';
import type { Position } from '@pokermate/shared';
import { classOf, type HandClass, type RangeChart, type RangePack } from '@pokermate/trainer';

export const SITUATIONS = ['open', 'vsOpen', 'vs3bet'] as const;
export type Situation = (typeof SITUATIONS)[number];

/** What the reader looks up: a situation, their seat and, facing an open, who raised. */
export interface Lookup {
  situation: Situation;
  seat: Position;
  opener: Position | null;
}

const ORDER: readonly Position[] = [
  'UTG',
  'UTG+1',
  'UTG+2',
  'MP',
  'LJ',
  'HJ',
  'CO',
  'BTN',
  'SB',
  'BB',
];

/** The lookup a chart answers. */
export function lookupOf({ spot }: RangeChart): Lookup {
  const { heroPos: seat, actionBefore } = spot;
  if (actionBefore === '') return { situation: 'open', seat, opener: null };
  if (actionBefore === '3bet') return { situation: 'vs3bet', seat, opener: null };
  return { situation: 'vsOpen', seat, opener: actionBefore.replace(/^open:/, '') as Position };
}

const inOrder = (seats: Iterable<Position>) =>
  [...new Set(seats)].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

export interface TableChoice {
  chart: RangeChart;
  lookup: Lookup;
  situations: Situation[];
  seats: Position[];
  openers: Position[];
}

/**
 * The chart for a lookup, and the choices the pack has beside it. When the pack has no such chart
 * the nearest one is used: same situation first, then same seat. Two charts for the same spot give
 * the first, as for the coach. Null only for a pack with no charts.
 */
export function chooseChart(pack: RangePack, want: Lookup): TableChoice | null {
  const all = pack.charts.map((chart) => ({ chart, lookup: lookupOf(chart) }));
  const score = (l: Lookup) =>
    (l.situation === want.situation ? 4 : 0) +
    (l.seat === want.seat ? 2 : 0) +
    (l.opener === want.opener ? 1 : 0);
  let best = all[0];
  for (const c of all) if (score(c.lookup) > score(best!.lookup)) best = c;
  if (!best) return null;
  const { lookup } = best;
  const same = all.map((c) => c.lookup).filter((l) => l.situation === lookup.situation);
  return {
    ...best,
    situations: SITUATIONS.filter((s) => all.some((c) => c.lookup.situation === s)),
    seats: inOrder(same.map((l) => l.seat)),
    openers: inOrder(same.flatMap((l) => (l.seat === lookup.seat && l.opener ? [l.opener] : []))),
  };
}

export interface HandLookup {
  lookup: Lookup;
  hand: HandClass | null;
  /** The player's real seat, when the tables use the nearest one instead (UTG+1, LJ and so on). */
  realSeat: Position | null;
  /** It is the player's turn before the flop and no table fits (a limped pot, a 4-bet). */
  noTable: boolean;
}

/** What to look up for a hand in progress, from the player's own view of it. */
export function lookupForHand(pack: RangePack, view: PlayerView): HandLookup | null {
  const seat = positions(view)[view.seat];
  if (!seat) return null;
  const near = chartPosition(seat);
  const key = spotKey(view);
  const chart =
    key &&
    pack.charts.find(
      (c) => c.spot.heroPos === key.heroPos && c.spot.actionBefore === key.actionBefore,
    );
  const hole = view.players.find((p) => p.seat === view.seat)?.holeCards;
  // The big blind is never first in, so it starts on its tables against an open.
  const first = pack.charts.some((c) => c.spot.heroPos === near && c.spot.actionBefore === '');
  return {
    lookup: chart
      ? lookupOf(chart)
      : { situation: first ? 'open' : 'vsOpen', seat: near, opener: null },
    hand: hole ? classOf(hole[0], hole[1]) : null,
    realSeat: near === seat ? null : seat,
    noTable: !chart && view.legal !== null && view.board.length === 0,
  };
}

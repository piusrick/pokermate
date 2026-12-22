import type { Card, Street } from '@pokermate/shared';
import { evaluateCards, type PlayerView } from '@pokermate/engine';
import { rangeCombos, type Combo } from '@pokermate/equity';
import { positionGroup, topClasses } from '@pokermate/bots';
import { styleRead, type CoachData } from './data';
import { preflopLine } from './spot';

/** What the coach thinks one opponent holds, and why. */
export interface OpponentRead {
  seat: number;
  style: string;
  /** Preflop picture: "open", "threeBet", "fourBet", "shove", "call", "bigBlindCall", "limp" or "blind" (checked the big blind). */
  preflop: string;
  /** Share of all starting hands before any postflop narrowing, 0 to 1. */
  preflopWidth: number;
  /** Combos the opponent may hold now, after card removal and postflop narrowing. */
  combos: Combo[];
  /** Share of all 1,326 combos still in the range, 0 to 1. */
  width: number;
}

const BOARD_AT: Record<string, number> = { flop: 3, turn: 4, river: 5 };

/** The hands between two widths of the hand order (e.g. calling hands: top 15% minus top 5%). */
function band(from: number, to: number): string[] {
  const inner = new Set(from > 0 ? topClasses(from) : []);
  return topClasses(Math.min(1, to)).filter((c) => !inner.has(c));
}

/** One opponent's likely range from their actions this hand and their table style. Never looks at hidden cards. */
export function readOpponent(
  view: PlayerView,
  seat: number,
  style: string,
  data: CoachData,
): OpponentRead {
  const s = styleRead(data, style);
  const line = preflopLine(view);
  const raiseIdx = line.raises.findIndex((r) => r.seat === seat);
  const lastRaise = line.raises.map((r) => r.seat).lastIndexOf(seat);
  let preflop = 'blind';
  let classes: string[];
  let width: number;
  const myRaises = line.raises.filter((r) => r.seat === seat);
  const biggest = myRaises.length > 0 ? myRaises[myRaises.length - 1]!.to : 0;
  const shoveAt = data.preflop.allIn.shoveBb * view.bigBlind;
  if (biggest >= shoveAt) {
    // A huge preflop raise (often all-in) is a much narrower range than an ordinary raise;
    // shorter shoves are a little wider.
    const a = data.preflop.allIn;
    preflop = 'shove';
    const sizeBb = biggest / view.bigBlind;
    width = Math.min(1, s.shove * Math.min(a.maxWiden, Math.max(1, a.refBb / sizeBb)));
    classes = topClasses(width);
  } else if (lastRaise >= 2) {
    preflop = 'fourBet';
    width = s.fourBet;
    classes = topClasses(width);
  } else if (lastRaise === 1) {
    preflop = 'threeBet';
    width = s.threeBet;
    classes = topClasses(width);
  } else if (raiseIdx === 0) {
    preflop = 'open';
    // Where they opened from, seen from their own seat.
    const group = positionGroup({ ...view, seat });
    width = group === 'bigBlind' ? s.open.late : s.open[group];
    classes = topClasses(width);
  } else if (line.callers.includes(seat)) {
    const bb = seat === view.bbSeat;
    preflop = bb ? 'bigBlindCall' : 'call';
    const calls = bb ? s.bigBlindCall : s.call;
    width = s.threeBet + calls;
    classes = band(s.threeBet, width);
  } else if (line.limpers.includes(seat)) {
    preflop = 'limp';
    width = s.limp;
    classes = topClasses(width);
  } else {
    // Checked the big blind or completed the small blind: anything they did not raise.
    width = 1;
    classes = band(s.threeBet, 1);
  }
  const hero = view.players.find((p) => p.seat === view.seat)?.holeCards ?? [];
  const known: Card[] = [...hero, ...view.board];
  let combos = rangeCombos(classes, known);
  // Postflop: each bet, raise or call keeps the stronger part of the range on that street's board.
  for (const street of ['flop', 'turn', 'river'] as Street[]) {
    const cards = BOARD_AT[street]!;
    if (view.board.length < cards) break;
    const acts = view.actions.filter((a) => a.street === street && a.seat === seat);
    if (acts.length === 0) continue;
    const kinds = acts.map((a) => a.action.type);
    const keep = kinds.includes('raise')
      ? s.keep.raise
      : kinds.includes('bet') || kinds.includes('allIn')
        ? s.keep.bet
        : kinds.includes('call')
          ? s.keep.call
          : 1;
    if (keep >= 1) continue;
    const board = view.board.slice(0, cards);
    const ranked = combos
      .map((c) => ({ c, score: evaluateCards([...c, ...board]) }))
      .sort((a, b) => b.score - a.score);
    combos = ranked.slice(0, Math.max(1, Math.ceil(ranked.length * keep))).map((x) => x.c);
  }
  return { seat, style, preflop, preflopWidth: width, combos, width: combos.length / 1326 };
}

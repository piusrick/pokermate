import type { Action, HandHistory, Position } from '@pokermate/shared';
import { positions } from '@pokermate/engine';

/**
 * Counts for one player in one hand. Every "chances" field is how often the player could
 * have done something; the matching field is how often they did. A hand counts at most once
 * per stat.
 */
export interface StatCounts {
  hands: number;
  vpip: number;
  pfr: number;
  threeBetChances: number;
  threeBets: number;
  foldToThreeBetChances: number;
  foldsToThreeBet: number;
  stealChances: number;
  steals: number;
  cbetChances: number;
  cbets: number;
  foldToCbetChances: number;
  foldsToCbet: number;
  checkRaiseChances: number;
  checkRaises: number;
  sawFlop: number;
  wentToShowdown: number;
  wonAtShowdown: number;
  /** Postflop bets and raises, and postflop calls, for the aggression factor. */
  postflopAggressive: number;
  postflopCalls: number;
}

export const EMPTY_COUNTS: StatCounts = {
  hands: 0,
  vpip: 0,
  pfr: 0,
  threeBetChances: 0,
  threeBets: 0,
  foldToThreeBetChances: 0,
  foldsToThreeBet: 0,
  stealChances: 0,
  steals: 0,
  cbetChances: 0,
  cbets: 0,
  foldToCbetChances: 0,
  foldsToCbet: 0,
  checkRaiseChances: 0,
  checkRaises: 0,
  sawFlop: 0,
  wentToShowdown: 0,
  wonAtShowdown: 0,
  postflopAggressive: 0,
  postflopCalls: 0,
};

const STEAL_POSITIONS = new Set<Position>(['CO', 'BTN', 'SB']);

/** Street total an action reaches, or null for fold, check and call. */
function raisedTo(action: Action): number | null {
  if (action.type === 'bet') return action.amount;
  if (action.type === 'raise' || action.type === 'allIn') return action.to;
  return null;
}

/** The position of `seat` in this hand (UTG ... BB), or null if it was not dealt in. */
export function positionOf(hand: HandHistory, seat: number): Position | null {
  const sb = hand.posts.find((p) => p.kind === 'smallBlind')?.seat ?? hand.buttonSeat;
  const bb = hand.posts.find((p) => p.kind === 'bigBlind')?.seat ?? hand.buttonSeat;
  const map = positions({
    buttonSeat: hand.buttonSeat,
    sbSeat: sb,
    bbSeat: bb,
    players: hand.seats.map((s) => ({ seat: s.seat })),
  });
  return map[seat] ?? null;
}

/**
 * Definitions:
 * - VPIP: put chips in voluntarily preflop. PFR: raised preflop.
 * - 3-bet: facing exactly one preflop raise, re-raised. Fold to 3-bet: raised, faced a re-raise, folded.
 * - Steal: first in from CO, BTN or SB (everyone before folded), raised.
 * - C-bet: last preflop raiser, first to bet on the flop. Fold to c-bet: faced that bet on the flop, folded.
 * - Check-raise: checked, faced a bet on the same street, raised.
 * - Went to showdown / won at showdown: out of hands where the player saw the flop.
 * - Aggression factor: postflop (bets + raises) / calls.
 */
export function handCounts(hand: HandHistory, seat: number): StatCounts {
  const c: StatCounts = { ...EMPTY_COUNTS, hands: 1 };
  const pos = positionOf(hand, seat);
  const pre = hand.actions.filter((a) => a.street === 'preflop');

  // Preflop.
  let level = hand.bigBlind;
  let raises = 0;
  let limped = false;
  let first = true;
  let threeBetSeen = false;
  let heroRaised = false;
  let foldTo3Seen = false;
  let lastRaiser: number | null = null;
  let foldedPreflop = false;
  for (const a of pre) {
    const to = raisedTo(a.action);
    const raise = to !== null && to > level;
    if (a.seat === seat) {
      if (a.action.type !== 'fold' && a.action.type !== 'check') c.vpip = 1;
      if (raise) c.pfr = 1;
      if (a.action.type === 'fold') foldedPreflop = true;
      if (first && raises === 0 && !limped && pos && STEAL_POSITIONS.has(pos)) {
        c.stealChances = 1;
        if (raise) c.steals = 1;
      }
      if (raises === 1 && !threeBetSeen && !heroRaised) {
        threeBetSeen = true;
        c.threeBetChances = 1;
        if (raise) c.threeBets = 1;
      }
      if (heroRaised && lastRaiser !== seat && !foldTo3Seen) {
        foldTo3Seen = true;
        c.foldToThreeBetChances = 1;
        if (a.action.type === 'fold') c.foldsToThreeBet = 1;
      }
      if (raise) heroRaised = true;
      first = false;
    }
    if (raise) {
      raises++;
      level = to;
      lastRaiser = a.seat;
    } else if (a.action.type === 'call' && raises === 0) {
      limped = true;
    }
  }

  const sawFlop =
    !foldedPreflop && hand.board.length >= 3 && hand.seats.some((s) => s.seat === seat);
  if (!sawFlop) return c;
  c.sawFlop = 1;

  // Flop c-bets.
  let flopBet = false;
  let cbetMade = false;
  let firstFlopAction = true;
  let facedCbet = false;
  for (const a of hand.actions) {
    if (a.street !== 'flop') continue;
    const aggressive = raisedTo(a.action) !== null;
    if (a.seat === seat) {
      if (firstFlopAction && lastRaiser === seat && !flopBet) {
        c.cbetChances = 1;
        if (aggressive) c.cbets = 1;
      }
      if (cbetMade && lastRaiser !== seat && !facedCbet) {
        facedCbet = true;
        c.foldToCbetChances = 1;
        if (a.action.type === 'fold') c.foldsToCbet = 1;
      }
      firstFlopAction = false;
    }
    if (aggressive && !flopBet) {
      flopBet = true;
      if (a.seat === lastRaiser) cbetMade = true;
    }
  }

  // Check-raises and aggression, every postflop street.
  for (const street of ['flop', 'turn', 'river'] as const) {
    let checked = false;
    let betAfterCheck = false;
    let done = false;
    for (const a of hand.actions) {
      if (a.street !== street) continue;
      const aggressive = raisedTo(a.action) !== null;
      if (a.seat === seat) {
        if (aggressive) c.postflopAggressive++;
        if (a.action.type === 'call') c.postflopCalls++;
        if (!done && checked && betAfterCheck) {
          done = true;
          c.checkRaiseChances = 1;
          if (aggressive) c.checkRaises = 1;
        }
        if (a.action.type === 'check') checked = true;
      } else if (checked && aggressive) {
        betAfterCheck = true;
      }
    }
  }

  // Showdown.
  const sd = hand.showdown;
  const folded = hand.actions.some((a) => a.seat === seat && a.action.type === 'fold');
  if (sd && !folded && sd.order.includes(seat)) {
    c.wentToShowdown = 1;
    if (hand.pots.some((p) => p.winners.includes(seat))) c.wonAtShowdown = 1;
  }
  return c;
}

export function addCounts(a: StatCounts, b: StatCounts): StatCounts {
  const out = { ...a };
  for (const k of Object.keys(out) as (keyof StatCounts)[]) out[k] = a[k] + b[k];
  return out;
}

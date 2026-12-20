import type { HandHistory } from '@pokermate/shared';
import { positions } from '@pokermate/engine';

/** How often the hero had each chance, and how often they took it. */
export interface StatCounts {
  hands: number;
  vpip: number;
  pfr: number;
  threeBetChances: number;
  threeBets: number;
  stealChances: number;
  steals: number;
  checkRaiseChances: number;
  checkRaises: number;
}

export const EMPTY_COUNTS: StatCounts = {
  hands: 0,
  vpip: 0,
  pfr: 0,
  threeBetChances: 0,
  threeBets: 0,
  stealChances: 0,
  steals: 0,
  checkRaiseChances: 0,
  checkRaises: 0,
};

const STEAL_SEATS = new Set(['CO', 'BTN', 'SB']);

/** Street total an action reaches, or null for fold, check and call. */
function raisedTo(action: HandHistory['actions'][number]['action']): number | null {
  if (action.type === 'bet') return action.amount;
  if (action.type === 'raise' || action.type === 'allIn') return action.to;
  return null;
}

/**
 * The hero's counts for one hand.
 * - VPIP: put chips in voluntarily preflop. PFR: raised preflop.
 * - 3-bet: facing exactly one preflop raise, re-raised.
 * - Steal: first in from the CO, button or small blind (everyone before folded), raised.
 * - Check-raise: checked, faced a bet on the same street, raised.
 */
export function handCounts(hand: HandHistory, seat: number): StatCounts {
  const c = { ...EMPTY_COUNTS, hands: 1 };
  const sb = hand.posts.find((p) => p.kind === 'smallBlind')?.seat ?? hand.buttonSeat;
  const bb = hand.posts.find((p) => p.kind === 'bigBlind')?.seat ?? hand.buttonSeat;
  const pos = positions({
    buttonSeat: hand.buttonSeat,
    sbSeat: sb,
    bbSeat: bb,
    players: hand.seats.map((s) => ({ seat: s.seat })),
  })[seat];

  // Preflop.
  let level = hand.bigBlind;
  let raises = 0;
  let limped = false;
  let firstAction = true;
  let threeBetChance = false;
  for (const a of hand.actions) {
    if (a.street !== 'preflop') break;
    const to = raisedTo(a.action);
    const raise = to !== null && to > level;
    if (a.seat === seat) {
      if (a.action.type !== 'fold' && a.action.type !== 'check') c.vpip = 1;
      if (raise) c.pfr = 1;
      if (firstAction && raises === 0 && !limped && pos && STEAL_SEATS.has(pos)) {
        c.stealChances = 1;
        if (raise) c.steals = 1;
      }
      if (raises === 1 && !threeBetChance) {
        threeBetChance = true;
        c.threeBetChances = 1;
        if (raise) c.threeBets = 1;
      }
      firstAction = false;
    }
    if (raise) {
      raises++;
      level = to;
    } else if (a.action.type === 'call' && raises === 0) {
      limped = true;
    }
  }

  // Postflop check-raises.
  for (const street of ['flop', 'turn', 'river'] as const) {
    let checked = false;
    let betAfterCheck = false;
    for (const a of hand.actions) {
      if (a.street !== street) continue;
      if (a.seat === seat) {
        if (checked && betAfterCheck) {
          c.checkRaiseChances = 1;
          if (raisedTo(a.action) !== null) c.checkRaises = 1;
          break;
        }
        if (a.action.type === 'check') checked = true;
      } else if (checked && raisedTo(a.action) !== null) {
        betAfterCheck = true;
      }
    }
  }
  return c;
}

export function addCounts(a: StatCounts, b: StatCounts): StatCounts {
  const out = { ...a };
  for (const k of Object.keys(out) as (keyof StatCounts)[]) out[k] = a[k] + b[k];
  return out;
}

/** A percentage to one decimal place, or null when there was no chance yet. */
export function pct(did: number, chances: number): number | null {
  return chances === 0 ? null : Math.round((did / chances) * 1000) / 10;
}

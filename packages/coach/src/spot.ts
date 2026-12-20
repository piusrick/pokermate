import type { Position } from '@pokermate/shared';
import { positions, type PlayerView } from '@pokermate/engine';
import type { SpotKey } from '@pokermate/trainer';

/** The 6-max chart position nearest to a seat's position at any table size. */
export function chartPosition(p: Position): Position {
  if (p === 'UTG+1' || p === 'UTG+2' || p === 'MP') return 'UTG';
  if (p === 'LJ') return 'HJ';
  return p;
}

export interface PreflopRaise {
  seat: number;
  to: number;
}

export interface PreflopLine {
  raises: PreflopRaise[];
  /** Seats that called before any raise (limpers). */
  limpers: number[];
  /** Seats that called a raise. */
  callers: number[];
}

/** Raises, limps and calls so far this hand, preflop. */
export function preflopLine(view: PlayerView): PreflopLine {
  const line: PreflopLine = { raises: [], limpers: [], callers: [] };
  let level = view.bigBlind;
  for (const a of view.actions) {
    if (a.street !== 'preflop') continue;
    const t = a.action;
    const to = t.type === 'raise' || t.type === 'allIn' ? t.to : t.type === 'bet' ? t.amount : null;
    if (to !== null && to > level) {
      line.raises.push({ seat: a.seat, to });
      level = to;
    } else if (t.type === 'call' || t.type === 'allIn') {
      (line.raises.length === 0 ? line.limpers : line.callers).push(a.seat);
    }
  }
  return line;
}

/**
 * The chart spot for the hero's preflop decision, or null when no chart shape fits
 * (limped pots, 4-bets and more).
 */
export function spotKey(view: PlayerView, stackBb = 100): SpotKey | null {
  const pos = positions(view);
  const hero = view.seat;
  const heroPos = pos[hero];
  if (!heroPos) return null;
  const line = preflopLine(view);
  const base = { tableSize: 6, heroPos: chartPosition(heroPos), stackBb };
  if (line.raises.length === 0)
    return line.limpers.length === 0 ? { ...base, actionBefore: '' } : null;
  const first = line.raises[0]!;
  if (line.raises.length === 1 && first.seat !== hero) {
    const opener = pos[first.seat];
    // Heads-up the button opens from the small blind: use the button charts.
    return opener ? { ...base, actionBefore: `open:${chartPosition(opener)}` } : null;
  }
  if (line.raises.length === 2 && first.seat === hero) return { ...base, actionBefore: '3bet' };
  return null;
}

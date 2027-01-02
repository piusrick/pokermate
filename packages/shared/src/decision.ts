import type { Position } from './poker';

/** An action by what it does; an all-in counts as a raise, or as a call when it does not raise. */
export type PlayKind = 'fold' | 'check' | 'call' | 'raise';

/** One of the player's own decisions, compared with the coach (My leaks). */
export interface ReviewedDecision {
  /** Place in the hand's action list, from 0. */
  index: number;
  street: 'preflop' | 'flop' | 'turn' | 'river';
  position: Position;
  /** What the player faced: nothing, one raise, a re-raise (all preflop), or a postflop bet. */
  facing: 'none' | 'open' | 'reraise' | 'bet';
  /** The coach's own suggestion and the rule (or "chart") behind it. */
  coach: PlayKind;
  rule: string;
  /** Every play that counts as fine; more than one in a close or mixed spot. */
  accepted: PlayKind[];
  played: PlayKind;
  /** Estimated cost of a wrong call or fold in big blinds; null when it cannot be priced. */
  costBb: number | null;
}

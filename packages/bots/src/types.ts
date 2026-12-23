import type { Action } from '@pokermate/shared';
import type { LegalActions, PlayerView, Rng } from '@pokermate/engine';
import type { Mood } from './human';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** A bot profile, loaded from data/bots/<id>.json. All fractions are 0 to 1. */
export interface BotProfile {
  id: string;
  /** Locale key for the profile's name. */
  nameKey: string;
  /** Calibration targets in percent (VPIP and PFR), from docs/SPEC.md "Bot opponents". */
  targets: { vpip: [number, number]; pfr: [number, number] };
  preflop: {
    /** Fraction of all hands (by combos) opened with a raise when first in, by position group. */
    open: { early: number; middle: number; late: number; smallBlind: number; headsUp: number };
    /** Extra fraction of hands limped when first in (beyond the open range). */
    limp: number;
    /** Open raise size in big blinds (plus one big blind per limper). */
    openSize: number;
    /** Raise over limpers with this fraction of hands; call with the next `overLimp`. */
    isoRaise: number;
    overLimp: number;
    /** Facing one raise: re-raise with the top `threeBet`, call with the next `call` (`bigBlindCall` from the big blind). */
    vsRaise: { threeBet: number; call: number; bigBlindCall: number };
    /** Facing a re-raise or more. */
    vsThreeBet: { fourBet: number; call: number };
    /** Random variation added to every threshold (plus or minus). */
    jitter: number;
  };
  postflop: {
    /** Monte Carlo samples for equity (capped at 2,000). */
    samples: number;
    /** Bet for value with at least this equity. */
    valueBet: number;
    /** Continuation-bet frequency on the flop as the preflop raiser. */
    cbet: number;
    /** Bluff frequency when checked to with a weak hand. */
    bluff: number;
    /** Call when equity >= pot odds x callFactor (below 1 calls light; above 1 folds more). */
    callFactor: number;
    /** Never fold a pair or better to a single bet (calling station tendency). */
    stickyPairs: boolean;
    /** Raise a bet with at least this equity. */
    raiseEquity: number;
    /** Bluff-raise frequency when facing a bet with a weak hand. */
    bluffRaise: number;
    /** Bet sizes as fractions of the pot: [small, large]. */
    betSizes: [number, number];
  };
}

/** Every bot implements one function, so stronger bots can be added later without touching the engine. */
export interface Bot {
  id: string;
  profile: BotProfile;
  /** `mood` (optional) adds tilt, slips, form and confidence; without it the bot plays its profile as written. */
  decide(view: PlayerView, legal: LegalActions, rng: Rng, mood?: Mood): Action;
}

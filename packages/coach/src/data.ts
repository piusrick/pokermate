import postflopJson from '../../../data/coach/postflop.json';
import preflopJson from '../../../data/coach/preflop.json';
import readsJson from '../../../data/coach/reads.json';

export interface StyleRead {
  open: { early: number; middle: number; late: number; smallBlind: number; headsUp: number };
  threeBet: number;
  call: number;
  bigBlindCall: number;
  fourBet: number;
  limp: number;
  keep: { bet: number; raise: number; call: number };
  /** How often this style folds when bet into after the flop, 0 to 1. */
  foldToBet: number;
  /** Share of hands this style moves all-in with before the flop for a big bet (refBb or more). */
  shove: number;
}

export interface ReadsData {
  default: string;
  styles: Record<string, StyleRead>;
}

export interface PreflopData {
  sizes: {
    openBb: number;
    smallBlindOpenBb: number;
    isoBbPerLimper: number;
    isoBaseBb: number;
    threeBetInPosition: number;
    threeBetOutOfPosition: number;
    fourBet: number;
  };
  looseOpenerWidth: number;
  looseOpenerCallTop: number;
  tightOpenerWidth: number;
  tightOpenerThreeBetTop: number;
  limped: { raiseTop: number; callTop: number };
  bigPot: { allInTop: number; callTop: number };
  /** Big preflop all-ins: how they are read and when the coach calls one. */
  allIn: {
    shoveBb: number;
    refBb: number;
    maxWiden: number;
    commitShare: number;
    callMargin: number;
    trials: number;
  };
}

export type RuleAction = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allIn';

export interface RuleCondition {
  facingBet?: boolean;
  minEdge?: number;
  minEquity?: number;
  minOverOdds?: number;
  minOuts?: number;
  minSpr?: number;
  maxEquity?: number;
  /** Chance everyone folds minus the break-even fold rate for this bet size. */
  minFoldEdge?: number;
  maxOpponents?: number;
  maxSpr?: number;
  streets?: string[];
  preflopAggressor?: boolean;
  headsUp?: boolean;
}

export interface PostflopRule {
  id: string;
  when: RuleCondition;
  do: RuleAction;
  size?: number;
  sizeOf?: 'pot' | 'bet';
}

export interface PostflopData {
  trials: number;
  /** How the coach estimates fold chances for bluffs. */
  foldModel: { checkedBonus: number; maxFold: number };
  rules: PostflopRule[];
}

/** Everything the coach reads from `data/coach/`. Tests pass edited copies to check the JSON drives the advice. */
export interface CoachData {
  reads: ReadsData;
  preflop: PreflopData;
  postflop: PostflopData;
}

export const DEFAULT_DATA: CoachData = {
  reads: readsJson as ReadsData,
  preflop: preflopJson as PreflopData,
  postflop: postflopJson as PostflopData,
};

export function styleRead(data: CoachData, style: string | undefined): StyleRead {
  return data.reads.styles[style ?? ''] ?? data.reads.styles[data.reads.default]!;
}

import type {
  Action,
  ActionRecord,
  Card,
  Chips,
  PostRecord,
  PotResult,
  SeatConfig,
  ShowdownRecord,
  Street,
} from '@pokermate/shared';
import type { Rng } from './rng';

export const ENGINE_VERSION = '0.1.0';

export interface HandMeta {
  id: string;
  sessionId: string;
  mode: 'bots' | 'room';
  startedAt: string;
}

export interface HandConfig {
  /** 2 to 10. */
  tableSize: number;
  buttonSeat: number;
  /** Players dealt into this hand (sitting-out and waiting players are left out by the table layer). */
  seats: SeatConfig[];
  /** Defaults to 50. */
  smallBlind?: number;
  /** Defaults to 100. */
  bigBlind?: number;
  /** Burn a card before the flop, turn and river. Defaults to false. */
  burns?: boolean;
  /** Seats that post a big blind to play at once (new or returning players). */
  posts?: number[];
  /**
   * Stop when betting is over with board cards still to come, so the players can choose how many
   * times to run it (`chooseRuns`). Private rooms only. Defaults to false.
   */
  runChoice?: boolean;
  meta?: HandMeta;
}

/** Where the deck comes from: a stored seed (bot hands), a live random source (rooms) or a fixed order (tests). */
export type DeckSource = { seed: string } | { rng: Rng } | { deck: Card[] };

export interface PlayerState {
  seat: number;
  startStack: Chips;
  stack: Chips;
  /** Chips put in on the current street. */
  committed: Chips;
  /** Chips put in over the whole hand. */
  total: Chips;
  folded: boolean;
  allIn: boolean;
  /** The street's highest bet when this player last acted voluntarily; null if not yet acted this street. */
  actedAt: Chips | null;
  hole: [Card, Card];
}

export interface HandResult {
  pots: PotResult[];
  /** Every full board when the hand was run two or three times. */
  boards?: Card[][];
  returned: { seat: number; amount: Chips } | null;
  showdown: ShowdownRecord | null;
  finalStacks: Record<number, Chips>;
  netResult: Record<number, Chips>;
}

export interface HandState {
  version: 1;
  config: Required<Omit<HandConfig, 'meta'>> & { meta: HandMeta };
  seed: string;
  deck: Card[];
  /** Index of the next card to deal. */
  next: number;
  players: PlayerState[];
  buttonSeat: number;
  sbSeat: number;
  bbSeat: number;
  smallBlind: Chips;
  bigBlind: Chips;
  street: Street;
  board: Card[];
  burns: Card[];
  /** `choosing`: all-in with cards to come, waiting for the number of runs. */
  status: 'betting' | 'choosing' | 'complete';
  toAct: number | null;
  /** Highest total bet on this street. */
  currentBet: Chips;
  /** Size of the largest full bet or raise this street; the minimum raise increment. */
  lastRaiseSize: Chips;
  /** Last player to bet or raise in the most recent betting round. */
  aggressor: number | null;
  posts: PostRecord[];
  actions: ActionRecord[];
  result: HandResult | null;
}

export interface LegalActions {
  seat: number;
  toCall: Chips;
  canCheck: boolean;
  call: { amount: Chips } | null;
  bet: { min: Chips; max: Chips } | null;
  raise: { min: Chips; max: Chips } | null;
  allIn: { to: Chips } | null;
}

export type EngineErrorCode =
  | 'OUT_OF_TURN'
  | 'HAND_COMPLETE'
  | 'ILLEGAL_ACTION'
  | 'INVALID_AMOUNT'
  | 'BELOW_MINIMUM'
  | 'ABOVE_STACK';

export interface EngineError {
  code: EngineErrorCode;
  message: string;
}

export type ActionResult = { ok: true; state: HandState } | { ok: false; error: EngineError };

export type { Action };

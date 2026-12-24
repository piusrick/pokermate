// Core poker types shared by the engine, bots, trainer, web app and room server.
// Starting contract from docs/SPEC.md ("Data model and hand history format").
// Changes from the spec are recorded in docs/DECISIONS.md.

export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
export type Suit = 's' | 'h' | 'd' | 'c';
export type Card = `${Rank}${Suit}`;

export const RANKS: readonly Rank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'T',
  'J',
  'Q',
  'K',
  'A',
];
export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'];

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

// Labels depend on table size (2 to 10 seats); heads-up uses BTN and BB.
export type Position = 'UTG' | 'UTG+1' | 'UTG+2' | 'MP' | 'LJ' | 'HJ' | 'CO' | 'BTN' | 'SB' | 'BB';

/** All amounts are integer chips. Bot games: big blind = 100 chips. */
export type Chips = number;

export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call'; amount: Chips } // chips added by this call
  | { type: 'bet'; amount: Chips } // total bet this street
  | { type: 'raise'; to: Chips } // raise to this total this street
  | { type: 'allIn'; to: Chips }; // total this street after going all-in

export interface SeatConfig {
  seat: number;
  name: string;
  isHero: boolean;
  botProfileId?: string;
  playerId?: string;
  stack: Chips;
}

export interface ActionRecord {
  seq: number;
  street: Street;
  seat: number;
  action: Action;
  potAfter: Chips;
  stackAfter: Chips;
}

/** A forced bet posted before the deal. */
export interface PostRecord {
  seat: number;
  kind: 'smallBlind' | 'bigBlind' | 'post';
  amount: Chips;
}

export interface PotResult {
  amount: Chips;
  eligibleSeats: number[];
  winners: number[];
  winningHand?: string;
  /** Which board decides this part of the pot (0, 1 or 2); only when the hand was run more than once. */
  run?: number;
}

export interface ShowdownRecord {
  /** Seats in the order they show (or muck). */
  order: number[];
  /** Seats that showed their cards at the table. */
  shown: number[];
  /** Seats that mucked at the table. Their cards are still in holeCards. */
  mucked: number[];
}

export interface HandHistory {
  schemaVersion: 1;
  id: string; // UUID
  sessionId: string; // bot session or room id
  mode: 'bots' | 'room';
  startedAt: string; // ISO 8601
  engineVersion: string;
  seed: string; // deck seed for exact replay (bot hands only; '' in rooms)
  tableSize: number; // 2 to 10
  bigBlind: Chips; // 100 in bot games; the host's choice in rooms
  smallBlind: Chips;
  buttonSeat: number;
  seats: SeatConfig[];
  posts: PostRecord[];
  holeCards: Record<number, [Card, Card]>; // bot hands: all seats; a room player's copy: own + shown only
  board: Card[];
  /** Every full board when the hand was run two or three times (the first equals `board`). */
  boards?: Card[][];
  burns: Card[];
  actions: ActionRecord[];
  pots: PotResult[];
  /** Uncalled chips returned before the pot was awarded. */
  returned: { seat: number; amount: Chips } | null;
  showdown: ShowdownRecord | null;
  netResult: Record<number, Chips>; // per seat; must sum to 0
  coachAdvice?: Record<number, string>; // action seq -> coach suggestion (training only)
  tags: string[];
  notes: string;
  flagged: boolean;
}

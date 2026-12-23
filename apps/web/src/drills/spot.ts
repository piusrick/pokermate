import type { Action, Card, Position, Street } from '@pokermate/shared';
import {
  applyAction,
  arrangeDeck,
  createHand,
  positions,
  replaySource,
  type HandConfig,
  type HandState,
} from '@pokermate/engine';
import type { StoredHand } from '../game/summary';
import { BIG_BLIND, HERO_SEAT, SMALL_BLIND } from '../game/setup';

/**
 * Spot analyser (owner request 21/12/2026): set up a hand by hand (your cards, position,
 * board and the action so far) and ask the coach. The hero is seat 0; the other seats' cards
 * are never shown or used (the coach only sees the hero's view).
 */
export const SPOT_SIZES = [2, 6, 9] as const;
export type SpotSize = (typeof SPOT_SIZES)[number];

export interface SpotSetup {
  tableSize: SpotSize;
  heroPosition: Position;
  heroCards: [Card, Card];
  /** 0, 3, 4 or 5 cards entered so far. */
  board: Card[];
  /** Everyone's starting stack in big blinds. */
  stackBb: number;
  /** The table style the coach assumes for every opponent. */
  style: string;
  /** The table of a hand from History; it replaces the table size, position and stacks above. */
  table?: HandConfig | undefined;
}

/** A hand from History, turned so the player sits in the hero's seat. */
export interface ImportedHand {
  table: HandConfig;
  heroCards: [Card, Card];
  board: Card[];
  actions: Action[];
  /** Playing style by seat, for the bots whose style is known. */
  styles: Record<number, string>;
  /** How many actions came before each of the player's decisions. */
  decisions: number[];
}

/** Only the player's own cards are taken over; the others stay unknown, as at the table. */
export function importHand(h: StoredHand): ImportedHand | null {
  const heroCards = h.holeCards[h.heroSeat];
  if (!heroCards) return null;
  const turn = (seat: number) => (seat - h.heroSeat + HERO_SEAT + h.tableSize) % h.tableSize;
  const { config: c } = replaySource(h);
  return {
    table: {
      ...c,
      buttonSeat: turn(c.buttonSeat),
      seats: c.seats.map((s) => ({ ...s, seat: turn(s.seat) })),
      posts: (c.posts ?? []).map(turn),
    },
    heroCards,
    board: [...h.board],
    actions: h.actions.map((a) => a.action),
    styles: Object.fromEntries(
      h.seats.flatMap((s) => (s.botProfileId ? [[turn(s.seat), s.botProfileId]] : [])),
    ),
    decisions: h.actions.flatMap((a, i) => (a.seat === h.heroSeat ? [i] : [])),
  };
}

function config(tableSize: number, buttonSeat: number, stackBb: number): HandConfig {
  return {
    tableSize,
    buttonSeat,
    smallBlind: SMALL_BLIND,
    bigBlind: BIG_BLIND,
    seats: Array.from({ length: tableSize }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === HERO_SEAT,
      stack: Math.round(stackBb) * BIG_BLIND,
    })),
  };
}

/** The positions the hero can pick at a table size, in table order (first to act first). */
export function positionsFor(tableSize: SpotSize): Position[] {
  const hand = createHand(config(tableSize, 0, 100), {
    deck: arrangeDeck(config(tableSize, 0, 100), {}),
  });
  const pos = positions(hand);
  const order = [hand.toAct!];
  for (let i = 1; i < tableSize; i++) order.push((order[0]! + i) % tableSize);
  return order.map((s) => pos[s]!);
}

/** The stages of a hand, in order, and how many board cards are out at each. */
export const STAGES = ['preflop', 'flop', 'turn', 'river'] as const;
export type Stage = (typeof STAGES)[number];
export const BOARD_AT: Record<Stage, number> = { preflop: 0, flop: 3, turn: 4, river: 5 };

const isStage = (s: Street | undefined): s is Stage => STAGES.includes(s as Stage);

export interface BuiltSpot {
  hand: HandState;
  /** The stage being played; once the betting is over, the stage of the last action. */
  stage: Stage;
  /** Actions that still apply after the setup changed (later ones are dropped). */
  actions: Action[];
  /** The hand reached a street whose board has not been entered yet. */
  needsBoard: boolean;
  /** The board cards the user entered (the engine may have dealt more for an all-in run-out). */
  knownBoard: Card[];
}

/** Seats, blinds and stacks that put the hero in the chosen position. */
function tableFor(setup: SpotSetup): HandConfig {
  for (let button = 0; button < setup.tableSize; button++) {
    const c = config(setup.tableSize, button, setup.stackBb);
    if (positions(createHand(c, { deck: arrangeDeck(c, {}) }))[HERO_SEAT] === setup.heroPosition)
      return c;
  }
  return config(setup.tableSize, 0, setup.stackBb);
}

/** Rebuild the hand from the setup and the actions entered so far. */
export function buildSpot(setup: SpotSetup, actions: readonly Action[]): BuiltSpot {
  const c = setup.table ?? tableFor(setup);
  let hand = createHand(c, { deck: arrangeDeck(c, { [HERO_SEAT]: setup.heroCards }, setup.board) });
  const kept: Action[] = [];
  for (const a of actions) {
    if (hand.status !== 'betting' || hand.board.length > setup.board.length) break;
    const res = applyAction(hand, a);
    if (!res.ok) break;
    hand = res.state;
    kept.push(a);
  }
  const street = hand.status === 'betting' ? hand.street : hand.actions.at(-1)?.street;
  return {
    hand,
    stage: isStage(street) ? street : 'preflop',
    actions: kept,
    // Once the betting is over there is nothing left to enter.
    needsBoard: hand.status === 'betting' && hand.board.length > setup.board.length,
    knownBoard: setup.board,
  };
}

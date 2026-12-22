import type { Action, Card, Position } from '@pokermate/shared';
import {
  applyAction,
  arrangeDeck,
  createHand,
  positions,
  type HandConfig,
  type HandState,
} from '@pokermate/engine';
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

export interface BuiltSpot {
  hand: HandState;
  /** Actions that still apply after the setup changed (later ones are dropped). */
  actions: Action[];
  /** The hand reached a street whose board has not been entered yet. */
  needsBoard: boolean;
  /** The board cards the user entered (the engine may have dealt more for an all-in run-out). */
  knownBoard: Card[];
}

/** Rebuild the hand from the setup and the actions entered so far. */
export function buildSpot(setup: SpotSetup, actions: readonly Action[]): BuiltSpot {
  let button = 0;
  for (; button < setup.tableSize; button++) {
    const c = config(setup.tableSize, button, setup.stackBb);
    if (positions(createHand(c, { deck: arrangeDeck(c, {}) }))[HERO_SEAT] === setup.heroPosition)
      break;
  }
  const c = config(setup.tableSize, button % setup.tableSize, setup.stackBb);
  let hand = createHand(c, { deck: arrangeDeck(c, { [HERO_SEAT]: setup.heroCards }, setup.board) });
  const kept: Action[] = [];
  for (const a of actions) {
    if (hand.status !== 'betting' || hand.board.length > setup.board.length) break;
    const res = applyAction(hand, a);
    if (!res.ok) break;
    hand = res.state;
    kept.push(a);
  }
  return {
    hand,
    actions: kept,
    // Once the betting is over there is nothing left to enter.
    needsBoard: hand.status === 'betting' && hand.board.length > setup.board.length,
    knownBoard: setup.board,
  };
}

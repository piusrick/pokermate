import { expect } from 'vitest';
import type { Action, Card, SeatConfig } from '@pokermate/shared';
import {
  applyAction,
  createDeck,
  createHand,
  legalActions,
  parseCards,
  type HandConfig,
  type HandState,
} from '../src/index';

export interface SetupOptions {
  stacks: number[];
  button?: number;
  /** Hole cards by seat, e.g. { 0: 'AsKs' }. */
  holes?: Record<number, string>;
  /** Board in deal order, e.g. 'AhKhQh 2c 3d'. */
  board?: string;
  smallBlind?: number;
  bigBlind?: number;
  burns?: boolean;
  posts?: number[];
  tableSize?: number;
  /** Seats to leave empty (stack ignored). */
  empty?: number[];
}

export function seatsFromStacks(stacks: number[], empty: number[] = []): SeatConfig[] {
  return stacks
    .map((stack, seat) => ({ seat, name: `P${seat}`, isHero: seat === 0, stack }))
    .filter((s) => !empty.includes(s.seat));
}

export function makeConfig(o: SetupOptions): HandConfig {
  return {
    tableSize: o.tableSize ?? o.stacks.length,
    buttonSeat: o.button ?? 0,
    seats: seatsFromStacks(o.stacks, o.empty),
    ...(o.smallBlind !== undefined ? { smallBlind: o.smallBlind } : {}),
    ...(o.bigBlind !== undefined ? { bigBlind: o.bigBlind } : {}),
    ...(o.burns !== undefined ? { burns: o.burns } : {}),
    ...(o.posts !== undefined ? { posts: o.posts } : {}),
  };
}

/** Dealt seats clockwise starting left of the button (the engine's deal order). */
export function dealOrder(config: HandConfig): number[] {
  const n = config.tableSize;
  return config.seats
    .map((s) => s.seat)
    .sort((a, b) => ((a - config.buttonSeat - 1 + n) % n) - ((b - config.buttonSeat - 1 + n) % n));
}

/** Build a deck that deals the requested hole cards and board; other cards fill the gaps. */
export function stackDeck(
  config: HandConfig,
  holes: Record<number, string> = {},
  board = '',
): Card[] {
  const order = dealOrder(config);
  const wanted = new Set<Card>();
  const holeCards = new Map<number, Card[]>();
  for (const [seat, str] of Object.entries(holes)) {
    const cards = parseCards(str);
    holeCards.set(Number(seat), cards);
    cards.forEach((c) => wanted.add(c));
  }
  const boardCards = parseCards(board);
  boardCards.forEach((c) => wanted.add(c));
  const spare = createDeck().filter((c) => !wanted.has(c));
  const take = (): Card => {
    const c = spare.shift();
    if (!c) throw new Error('deck exhausted');
    return c;
  };
  const deck: Card[] = [];
  for (let round = 0; round < 2; round++) {
    for (const seat of order) deck.push(holeCards.get(seat)?.[round] ?? take());
  }
  const burns = config.burns === true;
  const streetSizes = [3, 1, 1];
  let b = 0;
  for (const size of streetSizes) {
    if (burns) deck.push(take());
    for (let i = 0; i < size; i++) deck.push(boardCards[b++] ?? take());
  }
  while (spare.length) deck.push(take());
  return deck;
}

export function setup(o: SetupOptions): HandState {
  const config = makeConfig(o);
  return createHand(config, { deck: stackDeck(config, o.holes, o.board) });
}

/**
 * Apply shorthand actions in turn order:
 * f = fold, x = check, c = call, bN = bet N, rN = raise to N, a = all-in.
 */
export function play(state: HandState, ...moves: string[]): HandState {
  let s = state;
  for (const move of moves) {
    const legal = legalActions(s);
    if (!legal) throw new Error(`no player to act for move ${move}`);
    let action: Action;
    if (move === 'f') action = { type: 'fold' };
    else if (move === 'x') action = { type: 'check' };
    else if (move === 'c') {
      if (!legal.call) throw new Error(`seat ${legal.seat} cannot call`);
      action = { type: 'call', amount: legal.call.amount };
    } else if (move === 'a') {
      if (!legal.allIn) throw new Error(`seat ${legal.seat} cannot go all-in`);
      action = { type: 'allIn', to: legal.allIn.to };
    } else if (move.startsWith('b')) action = { type: 'bet', amount: Number(move.slice(1)) };
    else if (move.startsWith('r')) action = { type: 'raise', to: Number(move.slice(1)) };
    else throw new Error(`unknown move ${move}`);
    const result = applyAction(s, action);
    if (!result.ok) throw new Error(`move ${move} by seat ${legal.seat}: ${result.error.message}`);
    s = result.state;
  }
  return s;
}

export function expectError(state: HandState, action: Action, code: string, seat?: number): void {
  const result = applyAction(state, action, seat);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

export function totalChips(state: HandState): number {
  return state.players.reduce((sum, p) => sum + p.stack + p.total, 0);
}

export function finalStacks(state: HandState): Record<number, number> {
  if (!state.result) throw new Error('hand not complete');
  return state.result.finalStacks;
}

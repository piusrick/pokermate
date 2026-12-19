import type { Chips, SeatConfig } from '@pokermate/shared';
import { DEFAULT_BIG_BLIND, DEFAULT_SMALL_BLIND } from '@pokermate/shared';
import type { HandConfig } from './types';

/**
 * Between-hand table rules: who is dealt in, where the button goes, sitting out and joining.
 * Busted or removed seats are simply skipped: the button moves to the next occupied seat
 * (no casino "dead button" rule; see docs/DECISIONS.md).
 */

export type JoinRule = 'waitForBigBlind' | 'postBigBlind';
export type BustRule = 'remove' | 'refill';

export interface TablePlayerInput {
  seat: number;
  name: string;
  stack: Chips;
  isHero?: boolean;
  botProfileId?: string;
  playerId?: string;
}

export interface TablePlayer extends TablePlayerInput {
  status: 'active' | 'sittingOut';
  /** Will be dealt in once the big blind reaches this seat. */
  waitingForBigBlind: boolean;
  /** Will post a big blind and be dealt in on the next hand. */
  pendingPost: boolean;
}

export interface TableOptions {
  tableSize: number;
  players: TablePlayerInput[];
  smallBlind?: Chips;
  bigBlind?: Chips;
  /** Button for the first hand; defaults to the lowest occupied seat. */
  firstButton?: number;
  joinRule?: JoinRule;
  /** What happens to a bot that busts. Humans who bust sit out. */
  bustRule?: BustRule;
  refillStack?: Chips;
}

export interface TableState {
  tableSize: number;
  smallBlind: Chips;
  bigBlind: Chips;
  joinRule: JoinRule;
  bustRule: BustRule;
  refillStack: Chips;
  firstButton: number | null;
  /** Button seat of the last hand played; null before the first hand. */
  buttonSeat: number | null;
  players: TablePlayer[];
}

function checkSeat(tableSize: number, seat: number): void {
  if (!Number.isInteger(seat) || seat < 0 || seat >= tableSize)
    throw new RangeError(`Bad seat ${seat}`);
}

function toPlayer(input: TablePlayerInput): TablePlayer {
  return { ...input, status: 'active', waitingForBigBlind: false, pendingPost: false };
}

const bySeat = (a: { seat: number }, b: { seat: number }) => a.seat - b.seat;

export function createTable(options: TableOptions): TableState {
  const { tableSize } = options;
  if (!Number.isInteger(tableSize) || tableSize < 2 || tableSize > 10) {
    throw new RangeError('Table size must be 2 to 10');
  }
  const seen = new Set<number>();
  for (const p of options.players) {
    checkSeat(tableSize, p.seat);
    if (seen.has(p.seat)) throw new RangeError(`Seat ${p.seat} is taken twice`);
    seen.add(p.seat);
  }
  const bigBlind = options.bigBlind ?? DEFAULT_BIG_BLIND;
  return {
    tableSize,
    smallBlind: options.smallBlind ?? DEFAULT_SMALL_BLIND,
    bigBlind,
    joinRule: options.joinRule ?? 'waitForBigBlind',
    bustRule: options.bustRule ?? 'refill',
    refillStack: options.refillStack ?? bigBlind * 100,
    firstButton: options.firstButton ?? null,
    buttonSeat: null,
    players: options.players.map(toPlayer).sort(bySeat),
  };
}

function update(table: TableState, seat: number, change: Partial<TablePlayer>): TableState {
  if (!table.players.some((p) => p.seat === seat)) throw new RangeError(`Seat ${seat} is empty`);
  return {
    ...table,
    players: table.players.map((p) => (p.seat === seat ? { ...p, ...change } : p)),
  };
}

function joinFlags(table: TableState): Pick<TablePlayer, 'waitingForBigBlind' | 'pendingPost'> {
  return table.joinRule === 'waitForBigBlind'
    ? { waitingForBigBlind: true, pendingPost: false }
    : { waitingForBigBlind: false, pendingPost: true };
}

/** Seat a new player. Mid-game, they wait for the big blind or post one, as the table sets. */
export function addPlayer(
  table: TableState,
  input: TablePlayerInput,
  options: { midGame?: boolean } = {},
): TableState {
  checkSeat(table.tableSize, input.seat);
  if (table.players.some((p) => p.seat === input.seat))
    throw new RangeError(`Seat ${input.seat} is taken`);
  const player = { ...toPlayer(input), ...(options.midGame ? joinFlags(table) : {}) };
  return { ...table, players: [...table.players, player].sort(bySeat) };
}

export function removePlayer(table: TableState, seat: number): TableState {
  return { ...table, players: table.players.filter((p) => p.seat !== seat) };
}

export function sitOut(table: TableState, seat: number): TableState {
  return update(table, seat, {
    status: 'sittingOut',
    waitingForBigBlind: false,
    pendingPost: false,
  });
}

/** A returning player waits for the big blind or posts one, as for a new player. */
export function returnToPlay(table: TableState, seat: number): TableState {
  return update(table, seat, { status: 'active', ...joinFlags(table) });
}

/** Seats clockwise starting left of `from`. */
function after(seats: number[], from: number, tableSize: number): number[] {
  const d = (s: number) => (s - from - 1 + 2 * tableSize) % tableSize;
  return [...seats].sort((a, b) => d(a) - d(b));
}

function blindSeats(
  seats: number[],
  button: number,
  tableSize: number,
): { sb: number; bb: number } {
  const order = after(seats, button, tableSize);
  return seats.length === 2 ? { sb: button, bb: order[0]! } : { sb: order[0]!, bb: order[1]! };
}

/** Work out the next hand: who is dealt in, the button and any posted blinds. Null if fewer than two can play. */
export function nextHand(table: TableState): { table: TableState; config: HandConfig } | null {
  const n = table.tableSize;
  const eligible = table.players.filter((p) => p.status === 'active' && p.stack > 0);
  if (eligible.length < 2) return null;
  let dealt = eligible.filter((p) => !p.waitingForBigBlind).map((p) => p.seat);
  let waiting = eligible.filter((p) => p.waitingForBigBlind).map((p) => p.seat);
  if (dealt.length < 2) {
    // Not enough settled players to start: deal everyone in.
    dealt = eligible.map((p) => p.seat);
    waiting = [];
  }

  const button =
    table.buttonSeat === null
      ? table.firstButton !== null && dealt.includes(table.firstButton)
        ? table.firstButton
        : after(dealt, (table.firstButton ?? 0) - 1, n)[0]!
      : after(dealt, table.buttonSeat, n)[0]!;

  // A waiting player is dealt in on the hand where the big blind reaches them.
  for (const w of after(waiting, button, n)) {
    if (blindSeats([...dealt, w], button, n).bb === w) {
      dealt = [...dealt, w];
      break;
    }
  }

  const { sb, bb } = blindSeats(dealt, button, n);
  const dealtPlayers = table.players.filter((p) => dealt.includes(p.seat));
  const posts = dealtPlayers
    .filter((p) => p.pendingPost && p.seat !== sb && p.seat !== bb)
    .map((p) => p.seat);
  const seats: SeatConfig[] = dealtPlayers.map((p) => ({
    seat: p.seat,
    name: p.name,
    isHero: p.isHero ?? false,
    stack: p.stack,
    ...(p.botProfileId !== undefined ? { botProfileId: p.botProfileId } : {}),
    ...(p.playerId !== undefined ? { playerId: p.playerId } : {}),
  }));

  return {
    table: {
      ...table,
      players: table.players.map((p) =>
        dealt.includes(p.seat) ? { ...p, waitingForBigBlind: false, pendingPost: false } : p,
      ),
    },
    config: {
      tableSize: n,
      buttonSeat: button,
      seats,
      smallBlind: table.smallBlind,
      bigBlind: table.bigBlind,
      posts,
    },
  };
}

/** Apply a finished hand: update stacks, move the button and deal with busted players. */
export function recordHand(
  table: TableState,
  hand: { buttonSeat: number; netResult: Record<number, Chips> },
): TableState {
  const players: TablePlayer[] = [];
  for (const p of table.players) {
    const stack = p.stack + (hand.netResult[p.seat] ?? 0);
    if (stack > 0) players.push({ ...p, stack });
    else if (p.botProfileId === undefined) players.push({ ...p, stack: 0, status: 'sittingOut' });
    else if (table.bustRule === 'refill') players.push({ ...p, stack: table.refillStack });
    // bustRule 'remove': the bot's seat is emptied.
  }
  return { ...table, buttonSeat: hand.buttonSeat, players };
}

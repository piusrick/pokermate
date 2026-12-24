import type {
  Action,
  Card,
  Chips,
  PostRecord,
  PotResult,
  SeatConfig,
  ShowdownRecord,
} from '@pokermate/shared';
import { DEFAULT_BIG_BLIND, DEFAULT_SMALL_BLIND } from '@pokermate/shared';
import { createDeck, isCard } from './cards';
import { describeHand, evaluateCards } from './evaluator';
import { seededRng } from './rng';
import { shuffle } from './shuffle';
import type {
  ActionResult,
  DeckSource,
  EngineErrorCode,
  HandConfig,
  HandState,
  LegalActions,
  PlayerState,
} from './types';

const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** Clockwise distance from `from` to `seat`: 0 for the seat directly left of `from`. */
function distance(seat: number, from: number, tableSize: number): number {
  return (seat - from - 1 + 2 * tableSize) % tableSize;
}

/** Players in clockwise order starting left of `from`. */
function clockwise(state: HandState, from: number): PlayerState[] {
  const n = state.config.tableSize;
  return [...state.players].sort((a, b) => distance(a.seat, from, n) - distance(b.seat, from, n));
}

function validateConfig(config: HandConfig): void {
  const { tableSize, seats, buttonSeat } = config;
  if (!isInt(tableSize) || tableSize < 2 || tableSize > 10) {
    throw new RangeError('Table size must be 2 to 10');
  }
  if (seats.length < 2 || seats.length > tableSize)
    throw new RangeError('A hand needs 2 or more players');
  const used = new Set<number>();
  for (const s of seats) {
    if (!isInt(s.seat) || s.seat < 0 || s.seat >= tableSize || used.has(s.seat)) {
      throw new RangeError(`Bad seat ${s.seat}`);
    }
    used.add(s.seat);
    if (!isInt(s.stack) || s.stack <= 0)
      throw new RangeError(`Stack must be a positive integer (seat ${s.seat})`);
  }
  if (!used.has(buttonSeat)) throw new RangeError('The button must be on a dealt-in seat');
  const sb = config.smallBlind ?? DEFAULT_SMALL_BLIND;
  const bb = config.bigBlind ?? DEFAULT_BIG_BLIND;
  if (!isInt(sb) || !isInt(bb) || sb <= 0 || bb <= 0 || sb > bb) {
    throw new RangeError('Blinds must be positive integers with small blind <= big blind');
  }
  for (const p of config.posts ?? [])
    if (!used.has(p)) throw new RangeError(`Post from empty seat ${p}`);
}

function buildDeck(source: DeckSource): { deck: Card[]; seed: string } {
  if ('seed' in source)
    return { deck: shuffle(createDeck(), seededRng(source.seed)), seed: source.seed.toLowerCase() };
  if ('rng' in source) return { deck: shuffle(createDeck(), source.rng), seed: '' };
  const deck = [...source.deck];
  if (deck.length !== 52 || new Set(deck).size !== 52 || !deck.every(isCard)) {
    throw new RangeError('A fixed deck must hold 52 different cards');
  }
  return { deck, seed: '' };
}

function find(state: HandState, seat: number): PlayerState {
  const p = state.players.find((x) => x.seat === seat);
  if (!p) throw new Error(`No player in seat ${seat}`);
  return p;
}

function cloneState(s: HandState): HandState {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, hole: [p.hole[0], p.hole[1]] })),
    board: [...s.board],
    burns: [...s.burns],
    posts: [...s.posts],
    actions: [...s.actions],
  };
}

const ableToAct = (p: PlayerState) => !p.folded && !p.allIn;

function othersAbleToAct(state: HandState, p: PlayerState): number {
  return state.players.filter((x) => x !== p && ableToAct(x)).length;
}

function needsToAct(state: HandState, p: PlayerState): boolean {
  if (!ableToAct(p)) return false;
  if (p.committed < state.currentBet) return true;
  return p.actedAt === null && othersAbleToAct(state, p) > 0;
}

function nextToAct(state: HandState, from: number): number | null {
  return clockwise(state, from).find((p) => needsToAct(state, p))?.seat ?? null;
}

function pot(state: HandState): Chips {
  return state.players.reduce((sum, p) => sum + p.total, 0);
}

function putIn(p: PlayerState, chips: Chips): void {
  p.stack -= chips;
  p.committed += chips;
  p.total += chips;
  if (p.stack === 0) p.allIn = true;
}

/** Deal a new hand: post blinds, deal hole cards and find the first player to act. */
export function createHand(config: HandConfig, source: DeckSource): HandState {
  validateConfig(config);
  const { deck, seed } = buildDeck(source);
  const smallBlind = config.smallBlind ?? DEFAULT_SMALL_BLIND;
  const bigBlind = config.bigBlind ?? DEFAULT_BIG_BLIND;
  const seats: SeatConfig[] = [...config.seats]
    .sort((a, b) => a.seat - b.seat)
    .map((s) => ({ ...s }));

  const state: HandState = {
    version: 1,
    config: {
      tableSize: config.tableSize,
      buttonSeat: config.buttonSeat,
      seats,
      smallBlind,
      bigBlind,
      burns: config.burns ?? false,
      posts: [...(config.posts ?? [])],
      runChoice: config.runChoice ?? false,
      meta: config.meta ?? { id: '', sessionId: '', mode: 'bots', startedAt: '' },
    },
    seed,
    deck,
    next: 0,
    players: seats.map((s) => ({
      seat: s.seat,
      startStack: s.stack,
      stack: s.stack,
      committed: 0,
      total: 0,
      folded: false,
      allIn: false,
      actedAt: null,
      hole: ['2s', '2s'] as [Card, Card],
    })),
    buttonSeat: config.buttonSeat,
    sbSeat: -1,
    bbSeat: -1,
    smallBlind,
    bigBlind,
    street: 'preflop',
    board: [],
    burns: [],
    status: 'betting',
    toAct: null,
    currentBet: bigBlind,
    lastRaiseSize: bigBlind,
    aggressor: null,
    posts: [],
    actions: [],
    result: null,
  };

  const order = clockwise(state, state.buttonSeat);
  // Heads-up: the button is the small blind. Otherwise the blinds sit left of the button.
  const sb = order.length === 2 ? find(state, state.buttonSeat) : order[0]!;
  const bb = order.length === 2 ? order[0]! : order[1]!;
  state.sbSeat = sb.seat;
  state.bbSeat = bb.seat;

  // One card at a time, clockwise from the seat left of the button.
  const holes = new Map<number, Card[]>();
  for (let round = 0; round < 2; round++) {
    for (const p of order) holes.set(p.seat, [...(holes.get(p.seat) ?? []), deck[state.next++]!]);
  }
  for (const p of state.players) p.hole = holes.get(p.seat) as [Card, Card];

  const post = (p: PlayerState, kind: PostRecord['kind'], amount: Chips) => {
    const paid = Math.min(amount, p.stack);
    putIn(p, paid);
    state.posts.push({ seat: p.seat, kind, amount: paid });
  };
  post(sb, 'smallBlind', smallBlind);
  post(bb, 'bigBlind', bigBlind);
  for (const seat of state.config.posts) {
    if (seat !== sb.seat && seat !== bb.seat) post(find(state, seat), 'post', bigBlind);
  }

  state.toAct = nextToAct(state, bb.seat);
  if (state.toAct === null) endRound(state);
  return state;
}

/** The actions open to the player whose turn it is, or null when the hand is over. */
export function legalActions(state: HandState): LegalActions | null {
  if (state.status !== 'betting' || state.toAct === null) return null;
  const p = find(state, state.toAct);
  const toCall = Math.max(0, state.currentBet - p.committed);
  const maxTo = p.committed + p.stack;
  const open = othersAbleToAct(state, p) > 0;
  const rights = p.actedAt === null || state.currentBet - p.actedAt >= state.lastRaiseSize;
  const minRaiseTo = state.currentBet + state.lastRaiseSize;
  return {
    seat: p.seat,
    toCall,
    canCheck: toCall === 0,
    call: toCall > 0 ? { amount: Math.min(toCall, p.stack) } : null,
    bet:
      state.currentBet === 0 && open && maxTo >= state.bigBlind
        ? { min: state.bigBlind, max: maxTo }
        : null,
    raise:
      state.currentBet > 0 && open && rights && maxTo >= minRaiseTo
        ? { min: minRaiseTo, max: maxTo }
        : null,
    allIn:
      p.stack > 0 && (maxTo <= state.currentBet || (open && (state.currentBet === 0 || rights)))
        ? { to: maxTo }
        : null,
  };
}

const fail = (code: EngineErrorCode, message: string): ActionResult => ({
  ok: false,
  error: { code, message },
});

/**
 * Apply one action for the player to act. Returns a new state or a typed error; the input is never changed.
 * Pass `seat` to have the engine reject an action sent out of turn.
 */
export function applyAction(state: HandState, action: Action, seat?: number): ActionResult {
  if (state.status !== 'betting' || state.toAct === null)
    return fail('HAND_COMPLETE', 'The betting is over');
  if (seat !== undefined && seat !== state.toAct) {
    return fail('OUT_OF_TURN', `Seat ${seat} acted out of turn; seat ${state.toAct} is to act`);
  }
  const amount =
    action.type === 'call' || action.type === 'bet'
      ? action.amount
      : action.type === 'fold' || action.type === 'check'
        ? 0
        : action.to;
  if (!isInt(amount) || amount < 0)
    return fail('INVALID_AMOUNT', 'Amounts must be whole, non-negative chips');

  const legal = legalActions(state)!;
  const me = find(state, legal.seat);
  const maxTo = me.committed + me.stack;
  let to: Chips | null = null; // new street total for bets, raises and all-ins

  switch (action.type) {
    case 'fold':
      break;
    case 'check':
      if (!legal.canCheck) return fail('ILLEGAL_ACTION', 'Cannot check facing a bet');
      break;
    case 'call':
      if (!legal.call) return fail('ILLEGAL_ACTION', 'Nothing to call');
      if (action.amount !== legal.call.amount)
        return fail('INVALID_AMOUNT', `Call amount must be ${legal.call.amount}`);
      break;
    case 'bet':
      if (state.currentBet !== 0 || othersAbleToAct(state, me) === 0)
        return fail('ILLEGAL_ACTION', 'Cannot bet now');
      if (action.amount > maxTo) return fail('ABOVE_STACK', 'Bet is more than the stack');
      if (action.amount < state.bigBlind && action.amount !== maxTo) {
        return fail('BELOW_MINIMUM', `Minimum bet is ${state.bigBlind}`);
      }
      if (action.amount === 0) return fail('BELOW_MINIMUM', 'A bet must be more than zero');
      to = action.amount;
      break;
    case 'raise': {
      const rights = me.actedAt === null || state.currentBet - me.actedAt >= state.lastRaiseSize;
      if (state.currentBet === 0 || othersAbleToAct(state, me) === 0 || !rights) {
        return fail('ILLEGAL_ACTION', 'Cannot raise now');
      }
      if (action.to > maxTo) return fail('ABOVE_STACK', 'Raise is more than the stack');
      const min = state.currentBet + state.lastRaiseSize;
      if (action.to <= state.currentBet || (action.to < min && action.to !== maxTo)) {
        return fail('BELOW_MINIMUM', `Minimum raise is to ${min}`);
      }
      to = action.to;
      break;
    }
    case 'allIn':
      if (action.to !== maxTo) return fail('INVALID_AMOUNT', `All-in is to ${maxTo}`);
      if (!legal.allIn) return fail('ILLEGAL_ACTION', 'Cannot go all-in now; call or fold');
      to = maxTo;
      break;
  }

  const next = cloneState(state);
  const p = find(next, me.seat);
  if (action.type === 'fold') {
    p.folded = true;
  } else if (action.type === 'call') {
    putIn(p, action.amount);
  } else if (to !== null) {
    putIn(p, to - p.committed);
    if (to > next.currentBet) {
      const increment = to - next.currentBet;
      if (increment >= next.lastRaiseSize) next.lastRaiseSize = increment;
      next.currentBet = to;
      next.aggressor = p.seat;
    }
  }
  if (action.type !== 'fold') p.actedAt = next.currentBet;

  next.actions.push({
    seq: next.actions.length + 1,
    street: next.street,
    seat: p.seat,
    action,
    potAfter: pot(next),
    stackAfter: p.stack,
  });

  if (next.players.filter((x) => !x.folded).length === 1) {
    finish(next);
  } else {
    next.toAct = nextToAct(next, p.seat);
    if (next.toAct === null) endRound(next);
  }
  return { ok: true, state: next };
}

/** The most times one hand can be run. */
export const MAX_RUNS = 3;

const STREET_AFTER = { preflop: 'flop', flop: 'turn', turn: 'river' } as const;

/** Close the betting round and deal on until someone must act or the hand ends. */
function endRound(state: HandState): void {
  for (;;) {
    if (state.street === 'river' || state.street === 'showdown') {
      finish(state);
      return;
    }
    for (const p of state.players) {
      p.committed = 0;
      p.actedAt = null;
    }
    state.currentBet = 0;
    if (state.config.runChoice && state.players.filter(ableToAct).length < 2) {
      state.status = 'choosing';
      state.toAct = null;
      return;
    }
    state.street = STREET_AFTER[state.street];
    state.lastRaiseSize = state.bigBlind;
    if (state.config.burns) state.burns.push(state.deck[state.next++]!);
    const count = state.street === 'flop' ? 3 : 1;
    for (let i = 0; i < count; i++) state.board.push(state.deck[state.next++]!);

    if (state.players.filter(ableToAct).length >= 2) {
      state.aggressor = null;
      state.toAct = nextToAct(state, state.buttonSeat);
      if (state.toAct !== null) return;
    }
  }
}

/**
 * Deal the rest of an all-in hand once, twice or three times. The runs share the board so far and
 * the deck, so no card appears twice, and each run decides an equal part of every pot.
 */
export function chooseRuns(state: HandState, runs: number): ActionResult {
  if (state.status !== 'choosing') return fail('ILLEGAL_ACTION', 'There is no run to choose now');
  if (!isInt(runs) || runs < 1 || runs > MAX_RUNS)
    return fail('INVALID_AMOUNT', `A hand is run 1 to ${MAX_RUNS} times`);
  const next = cloneState(state);
  const boards = Array.from({ length: runs }, () => {
    const board = [...state.board];
    while (board.length < 5) {
      if (next.config.burns) next.burns.push(next.deck[next.next++]!);
      const count = board.length === 0 ? 3 : 1;
      for (let i = 0; i < count; i++) board.push(next.deck[next.next++]!);
    }
    return board;
  });
  next.board = [...boards[0]!];
  finish(next, boards);
  return { ok: true, state: next };
}

/** Return the uncalled bet, build the pots, award them on each board and record the showdown. */
function finish(state: HandState, boards: Card[][] = [state.board]): void {
  state.status = 'complete';
  state.toAct = null;
  const n = state.config.tableSize;
  const fromButton = (a: number, b: number) =>
    distance(a, state.buttonSeat, n) - distance(b, state.buttonSeat, n);

  // Uncalled bet: the top contributor gets back whatever nobody else matched.
  const contrib = new Map(state.players.map((p) => [p.seat, p.total]));
  const sorted = [...state.players].sort((a, b) => b.total - a.total);
  const top = sorted[0]!;
  const second = sorted[1]!;
  let returned: { seat: number; amount: Chips } | null = null;
  if (top.total > second.total) {
    returned = { seat: top.seat, amount: top.total - second.total };
    contrib.set(top.seat, second.total);
  }

  const live = state.players.filter((p) => !p.folded);
  const winnings = new Map<number, Chips>(state.players.map((p) => [p.seat, 0]));
  const pots: PotResult[] = [];
  let showdown: ShowdownRecord | null = null;

  if (live.length === 1) {
    const amount = [...contrib.values()].reduce((a, b) => a + b, 0);
    const winner = live[0]!.seat;
    pots.push({ amount, eligibleSeats: [winner], winners: [winner] });
    winnings.set(winner, amount);
  } else {
    const levels = [...new Set(live.map((p) => contrib.get(p.seat)!))].sort((a, b) => a - b);
    let prev = 0;
    const raw: { amount: Chips; eligible: number[] }[] = [];
    for (const level of levels) {
      let amount = 0;
      for (const c of contrib.values()) amount += Math.min(c, level) - Math.min(c, prev);
      const eligible = live
        .filter((p) => contrib.get(p.seat)! >= level)
        .map((p) => p.seat)
        .sort((a, b) => a - b);
      const last = raw[raw.length - 1];
      if (last && last.eligible.join() === eligible.join()) last.amount += amount;
      else if (amount > 0) raw.push({ amount, eligible });
      prev = level;
    }
    // Chips folded players put in above the top live level (if any) join the last pot.
    let extra = 0;
    for (const c of contrib.values()) extra += Math.max(0, c - prev);
    if (extra > 0) raw[raw.length - 1]!.amount += extra;

    boards.forEach((board, run) => {
      const scores = new Map(live.map((p) => [p.seat, evaluateCards([...p.hole, ...board])]));
      for (const { amount: whole, eligible } of raw) {
        // Each board decides an equal part of the pot; odd chips go to the earlier boards.
        const amount = Math.floor(whole / boards.length) + (run < whole % boards.length ? 1 : 0);
        if (amount === 0) continue;
        const best = Math.max(...eligible.map((s) => scores.get(s)!));
        const winners = eligible.filter((s) => scores.get(s) === best);
        const share = Math.floor(amount / winners.length);
        let odd = amount - share * winners.length;
        for (const w of [...winners].sort(fromButton)) {
          winnings.set(w, winnings.get(w)! + share + (odd > 0 ? 1 : 0));
          if (odd > 0) odd--;
        }
        const first = find(state, winners[0]!);
        pots.push({
          amount,
          eligibleSeats: [...eligible],
          winners,
          winningHand: describeHand([...first.hole, ...board]).text,
          ...(boards.length > 1 ? { run } : {}),
        });
      }
    });

    // Showdown order: last aggressor of the final betting round, else first live player left of the button.
    const order = live.map((p) => p.seat).sort(fromButton);
    const lead =
      state.aggressor !== null && order.includes(state.aggressor) ? state.aggressor : order[0]!;
    const start = order.indexOf(lead);
    const ordered = [...order.slice(start), ...order.slice(0, start)];
    const potWinners = new Set(pots.flatMap((p) => p.winners));
    const everyoneShows = live.some((p) => p.allIn);
    const shown = ordered.filter((s, i) => everyoneShows || i === 0 || potWinners.has(s));
    showdown = { order: ordered, shown, mucked: ordered.filter((s) => !shown.includes(s)) };
    state.street = 'showdown';
  }

  const finalStacks: Record<number, Chips> = {};
  const netResult: Record<number, Chips> = {};
  for (const p of state.players) {
    const back = returned?.seat === p.seat ? returned.amount : 0;
    finalStacks[p.seat] = p.stack + back + winnings.get(p.seat)!;
    netResult[p.seat] = finalStacks[p.seat]! - p.startStack;
  }
  state.result = {
    pots,
    ...(boards.length > 1 ? { boards } : {}),
    returned,
    showdown,
    finalStacks,
    netResult,
  };
}

/** On timeout: check if checking is legal, otherwise fold. */
export function timeoutAction(state: HandState): Action {
  return legalActions(state)?.canCheck ? { type: 'check' } : { type: 'fold' };
}

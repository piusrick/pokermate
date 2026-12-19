import { describe, expect, it } from 'vitest';
import {
  addPlayer,
  createHand,
  createTable,
  handHistory,
  legalActions,
  nextHand,
  recordHand,
  removePlayer,
  returnToPlay,
  sitOut,
  type TableOptions,
} from '../src/index';
import { play } from './helpers';

const players = (seats: number[], stack = 10000) =>
  seats.map((seat) => ({ seat, name: `P${seat}`, stack, botProfileId: 'tag' }));

const table = (o: Partial<TableOptions> & { seats: number[] }) =>
  createTable({ tableSize: 6, firstButton: 0, players: players(o.seats), ...o });

const SEED = '0123456789abcdef0123456789abcdef';

describe('empty seats and busted bots (Blinds and order of action, rule 5)', () => {
  it('button moves to the next occupied seat when a seat is emptied', () => {
    let t = table({ seats: [0, 1, 2, 3, 4, 5], firstButton: 2 });
    const h = nextHand(t)!;
    expect(h.config.buttonSeat).toBe(2);
    t = removePlayer(recordHand(h.table, { buttonSeat: 2, netResult: {} }), 3);
    expect(nextHand(t)!.config.buttonSeat).toBe(4);
  });

  it('blinds move to the next occupied seats when the small blind seat is emptied', () => {
    let t = table({ seats: [0, 1, 2, 3, 4, 5], firstButton: 0 });
    const h = nextHand(t)!;
    t = removePlayer(recordHand(h.table, { buttonSeat: 0, netResult: {} }), 2);
    const config = nextHand(t)!.config;
    const s = createHand(config, { seed: SEED });
    expect([s.buttonSeat, s.sbSeat, s.bbSeat]).toEqual([1, 3, 4]);
  });

  it('busted bot seat is removed or refilled according to session settings', () => {
    const net = { 0: 10000, 1: -10000 };
    const removed = recordHand(table({ seats: [0, 1, 2], bustRule: 'remove' }), {
      buttonSeat: 0,
      netResult: net,
    });
    expect(removed.players.map((p) => p.seat)).toEqual([0, 2]);
    const refilled = recordHand(
      table({ seats: [0, 1, 2], bustRule: 'refill', refillStack: 8000 }),
      {
        buttonSeat: 0,
        netResult: net,
      },
    );
    expect(refilled.players.map((p) => [p.seat, p.stack])).toEqual([
      [0, 20000],
      [1, 8000],
      [2, 10000],
    ]);
    // A busted human (no bot profile) sits out instead.
    const human = createTable({
      tableSize: 3,
      firstButton: 0,
      players: [{ seat: 0, name: 'Hero', stack: 10000 }, ...players([1, 2])],
      bustRule: 'refill',
      refillStack: 8000,
    });
    const after = recordHand(human, { buttonSeat: 0, netResult: { 0: -10000, 1: 10000 } });
    expect(after.players.find((p) => p.seat === 0)).toMatchObject({
      stack: 0,
      status: 'sittingOut',
    });
  });
});

describe('table sizes (Private room table rules, rule 1)', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('a full hand plays correctly at a %i-seat table', (n) => {
    const seats = Array.from({ length: n }, (_, i) => i);
    const h = nextHand(createTable({ tableSize: n, firstButton: 0, players: players(seats) }))!;
    let s = createHand(h.config, { seed: SEED });
    while (s.status === 'betting') {
      const legal = legalActions(s)!;
      s = play(s, legal.canCheck ? 'x' : 'c');
    }
    expect(s.board).toHaveLength(5);
    const history = handHistory(s);
    expect(Object.keys(history.holeCards)).toHaveLength(n);
    expect(Object.values(history.netResult).reduce((a, b) => a + b, 0)).toBe(0);
    expect(Object.values(s.result!.finalStacks).reduce((a, b) => a + b, 0)).toBe(n * 10000);
  });

  it('table sizes below 2 or above 10 are rejected', () => {
    expect(() => createTable({ tableSize: 1, players: [] })).toThrow();
    expect(() => createTable({ tableSize: 11, players: [] })).toThrow();
    expect(() =>
      createHand(
        {
          tableSize: 11,
          buttonSeat: 0,
          seats: players([0, 1]).map((p) => ({ ...p, isHero: false })),
        },
        { seed: SEED },
      ),
    ).toThrow();
    expect(() =>
      createHand(
        { tableSize: 2, buttonSeat: 0, seats: players([0]).map((p) => ({ ...p, isHero: false })) },
        { seed: SEED },
      ),
    ).toThrow();
  });
});

describe('joining mid-game (Private room table rules, rule 2)', () => {
  it('new player with "wait" setting is dealt in only when the big blind reaches them', () => {
    let t = table({ seats: [0, 1, 2], joinRule: 'waitForBigBlind' });
    t = addPlayer(t, { seat: 3, name: 'New', stack: 10000 }, { midGame: true });
    const h1 = nextHand(t)!; // button 0, SB 1, BB 2
    expect(h1.config.seats.map((s) => s.seat)).toEqual([0, 1, 2]);
    t = recordHand(h1.table, { buttonSeat: 0, netResult: {} });
    const h2 = nextHand(t)!; // button 1, SB 2, BB 3
    expect(h2.config.seats.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    expect(createHand(h2.config, { seed: SEED }).bbSeat).toBe(3);
    expect(h2.table.players.find((p) => p.seat === 3)!.waitingForBigBlind).toBe(false);
  });

  it('new player with "post" setting posts a big blind and is dealt in at once', () => {
    let t = table({ seats: [0, 1, 2], joinRule: 'postBigBlind' });
    t = addPlayer(t, { seat: 3, name: 'New', stack: 10000 }, { midGame: true });
    const h = nextHand(t)!;
    expect(h.config.seats.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    expect(h.config.posts).toEqual([3]);
    const s = createHand(h.config, { seed: SEED });
    expect(s.posts).toContainEqual({ seat: 3, kind: 'post', amount: 100 });
    // Seat 3 sits left of the big blind, so acts first, already has 100 in, and may check if everyone limps.
    expect(s.toAct).toBe(3);
    expect(legalActions(s)!.canCheck).toBe(true);
    expect(nextHand(recordHand(h.table, { buttonSeat: 0, netResult: {} }))!.config.posts).toEqual(
      [],
    );
  });

  it('seating a player in an occupied seat is rejected', () => {
    expect(() => addPlayer(table({ seats: [0, 1] }), { seat: 1, name: 'X', stack: 100 })).toThrow();
  });
});

describe('sitting out (Private room table rules, rule 3)', () => {
  it('a sitting-out player is skipped for cards and action and posts no blinds', () => {
    const t = sitOut(table({ seats: [0, 1, 2, 3] }), 1);
    const h = nextHand(t)!;
    expect(h.config.seats.map((s) => s.seat)).toEqual([0, 2, 3]);
    const s = createHand(h.config, { seed: SEED });
    expect([s.buttonSeat, s.sbSeat, s.bbSeat]).toEqual([0, 2, 3]);
  });

  it('a returning player waits for the big blind or posts one, as for a new player', () => {
    // Wait rule: seat 3 comes back and is skipped until the big blind reaches seat 3.
    let t = returnToPlay(sitOut(table({ seats: [0, 1, 2, 3], joinRule: 'waitForBigBlind' }), 3), 3);
    const h1 = nextHand(t)!;
    expect(h1.config.seats.map((s) => s.seat)).toEqual([0, 1, 2]);
    t = recordHand(h1.table, { buttonSeat: 0, netResult: {} });
    expect(nextHand(t)!.config.seats.map((s) => s.seat)).toEqual([0, 1, 2, 3]);
    // Post rule: seat 3 comes back and posts at once.
    const p = returnToPlay(sitOut(table({ seats: [0, 1, 2, 3], joinRule: 'postBigBlind' }), 3), 3);
    expect(nextHand(p)!.config.posts).toEqual([3]);
  });

  it('no hand starts with fewer than two players able to play', () => {
    expect(nextHand(sitOut(table({ seats: [0, 1] }), 1))).toBeNull();
  });
});

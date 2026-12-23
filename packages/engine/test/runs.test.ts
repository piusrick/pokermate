import { describe, expect, it } from 'vitest';
import type { Card } from '@pokermate/shared';
import {
  applyAction,
  chooseRuns,
  createHand,
  handHistory,
  playerView,
  replaySteps,
  toPokerStarsText,
  type HandState,
} from '../src/index';
import { finalStacks, makeConfig, play, setup, stackDeck, type SetupOptions } from './helpers';

const CARDS = 'board cards';

/** A hand that stops for the run choice; `board` lists run 1, then the cards of later runs. */
function roomHand(o: SetupOptions, board = ''): HandState {
  const config = { ...makeConfig(o), runChoice: true };
  const [first = '', later = ''] = board.split('|');
  const deck = stackDeck(config, o.holes, first);
  if (later) {
    // Move the cards wanted for later runs to just after the first board.
    const want = later.trim().split(/\s+/) as Card[];
    const at = config.seats.length * 2 + 5;
    const head = deck.slice(0, at);
    if (want.some((c) => head.includes(c))) throw new Error(`${CARDS} clash`);
    const tail = deck.slice(at).filter((c) => !want.includes(c));
    return createHand(config, { deck: [...head, ...want, ...tail] });
  }
  return createHand(config, { deck });
}

function run(state: HandState, runs: number): HandState {
  const r = chooseRuns(state, runs);
  if (!r.ok) throw new Error(r.error.message);
  return r.state;
}

describe('running it more than once (rooms)', () => {
  it('stops for the choice when players are all-in on every street before the river', () => {
    const o = { stacks: [10000, 10000] };
    for (const [moves, cards] of [
      [['a', 'c'], 0],
      [['c', 'x', 'a', 'c'], 3],
      [['c', 'x', 'x', 'x', 'a', 'c'], 4],
    ] as const) {
      const s = play(roomHand(o), ...moves);
      expect(s.status).toBe('choosing');
      expect(s.board).toHaveLength(cards);
      expect(s.toAct).toBeNull();
      expect(s.result).toBeNull();
    }
  });

  it('does not stop for an all-in on the river, a fold, or a hand without the option', () => {
    const o = { stacks: [10000, 10000] };
    const river = play(roomHand(o), 'c', 'x', 'x', 'x', 'x', 'x', 'a', 'c');
    expect(river.status).toBe('complete');
    expect(play(roomHand(o), 'a', 'f').status).toBe('complete');
    expect(play(setup(o), 'a', 'c').status).toBe('complete');
  });

  it('stops when one player still has chips, and when the blinds put everyone all-in', () => {
    expect(play(roomHand({ stacks: [10000, 400] }), 'r400', 'c').status).toBe('choosing');
    expect(roomHand({ stacks: [50, 100] }).status).toBe('choosing');
  });

  it('while choosing, hole cards stay hidden and no betting action is accepted', () => {
    const s = play(roomHand({ stacks: [10000, 10000] }), 'a', 'c');
    expect(playerView(s, 0).players.find((p) => p.seat === 1)!.holeCards).toBeNull();
    expect(applyAction(s, { type: 'check' }).ok).toBe(false);
  });

  it('takes only 1, 2 or 3 runs, and only while choosing', () => {
    const start = roomHand({ stacks: [10000, 10000] });
    expect(chooseRuns(start, 1).ok).toBe(false);
    const s = play(start, 'a', 'c');
    for (const bad of [0, 4, 1.5, NaN]) expect(chooseRuns(s, bad).ok).toBe(false);
    expect(chooseRuns(run(s, 2), 2).ok).toBe(false);
  });

  it('once gives exactly the same result as a hand without the choice', () => {
    const o = { stacks: [10000, 6000, 3000] };
    const plain = play(setup(o), 'a', 'c', 'c');
    const once = run(play(roomHand(o), 'a', 'c', 'c'), 1);
    expect(once.result).toEqual(plain.result);
    expect(once.board).toEqual(plain.board);
    expect(once.result!.boards).toBeUndefined();
  });

  it('twice from the flop: both boards share the flop, no card repeats, half the pot each', () => {
    // Aces hold on board 1; kings hit the last king on board 2.
    const s = play(
      roomHand({ stacks: [10000, 10000], holes: { 0: 'AsAh', 1: 'KsKh' } }, '2c7d9h 3s 4d | Kd 5c'),
      'c',
      'x',
      'a',
      'c',
    );
    const done = run(s, 2);
    expect(done.result!.boards).toEqual([
      ['2c', '7d', '9h', '3s', '4d'],
      ['2c', '7d', '9h', 'Kd', '5c'],
    ]);
    expect(done.board).toEqual(done.result!.boards![0]);
    expect(done.result!.pots.map((p) => [p.run, p.amount, p.winners])).toEqual([
      [0, 10000, [0]],
      [1, 10000, [1]],
    ]);
    expect(done.result!.netResult).toEqual({ 0: 0, 1: 0 });
  });

  it('three runs from preflop use fifteen different cards, for up to ten players', () => {
    const stacks = Array.from({ length: 10 }, (_, i) => 1000 * (i + 1));
    let s = roomHand({ stacks });
    while (s.status === 'betting') s = play(s, 'a');
    const done = run(s, 3);
    const boards = done.result!.boards!;
    expect(boards.map((b) => b.length)).toEqual([5, 5, 5]);
    const all = [...boards.flat(), ...done.players.flatMap((p) => p.hole)];
    expect(new Set(all).size).toBe(35);
    const total = stacks.reduce((a, b) => a + b, 0);
    expect(Object.values(finalStacks(done)).reduce((a, b) => a + b, 0)).toBe(total);
  });

  it('splits every side pot across the runs, and odd chips go to the earlier boards', () => {
    // Main pot 3 x 1000 and side pot 2 x 1000, then an uncalled 500 goes back.
    let s = roomHand({ stacks: [2500, 1000, 2000] });
    while (s.status === 'betting') s = play(s, 'a');
    const done = run(s, 3);
    const by = (seats: number) =>
      done.result!.pots.filter((p) => p.eligibleSeats.length === seats).map((p) => p.amount);
    expect(by(3)).toEqual([1000, 1000, 1000]);
    expect(by(2)).toEqual([667, 667, 666]);
    expect(done.result!.returned).toEqual({ seat: 0, amount: 500 });
    expect(Object.values(done.result!.netResult).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('a pot smaller than the number of runs makes no empty pots', () => {
    const s = roomHand({ stacks: [1, 1], smallBlind: 1, bigBlind: 2 });
    const done = run(s, 3);
    expect(done.result!.pots.map((p) => p.amount)).toEqual([1, 1]);
  });

  it('is replayed with the same boards, with and without burn cards, also from a room copy', () => {
    for (const burns of [false, true])
      for (const moves of [
        ['a', 'c'],
        ['c', 'x', 'a', 'c'],
        ['c', 'x', 'x', 'x', 'a', 'c'],
      ])
        for (const runs of [2, 3]) {
          const done = run(play(roomHand({ stacks: [9000, 9000], burns }), ...moves), runs);
          const h = JSON.parse(JSON.stringify(handHistory(done))) as ReturnType<typeof handHistory>;
          const steps = replaySteps(h);
          expect(steps).toHaveLength(moves.length + 1);
          expect(steps.at(-1)!.result).toEqual(done.result);
          expect(steps.at(-1)!.burns).toEqual(done.burns);
          const copy = replaySteps({ ...h, burns: [], seed: '' }).at(-1)!;
          expect(copy.result!.boards).toEqual(done.result!.boards);
        }
  });

  it('the text export lists each run, its board and who collected', () => {
    const s = play(
      roomHand({ stacks: [10000, 10000], holes: { 0: 'AsAh', 1: 'KsKh' } }, '2c7d9h 3s 4d | Kd 5c'),
      'c',
      'x',
      'a',
      'c',
    );
    const text = toPokerStarsText(handHistory(run(s, 2)));
    for (const line of [
      '*** FIRST TURN *** [2c 7d 9h] [3s]',
      '*** SECOND RIVER *** [2c 7d 9h Kd] [5c]',
      '*** FIRST SHOW DOWN ***',
      'P0: shows [As Ah] (a pair)',
      'P0 collected 10000 from pot',
      '*** SECOND SHOW DOWN ***',
      'P1: shows [Ks Kh] (three of a kind)',
      'P1 collected 10000 from pot',
      'Hand was run twice',
      'FIRST Board [2c 7d 9h 3s 4d]',
      'SECOND Board [2c 7d 9h Kd 5c]',
    ])
      expect(text).toContain(line + '\n');
    expect(text.match(/\*\*\* FLOP \*\*\*/g)).toHaveLength(1);
  });
});

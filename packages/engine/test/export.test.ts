import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  handHistory,
  toPokerStarsText,
  type HandConfig,
} from '../src/index';
import { stackDeck } from './helpers';

const NAMES = ['Mei', 'Wei', 'Arjun', 'Olivia', 'Hero', 'Jack'];

function sample(actions: Action[], holes: Record<number, string>, board: string, stacks = 30_000) {
  const config: HandConfig = {
    tableSize: 6,
    buttonSeat: 5,
    smallBlind: 150,
    bigBlind: 300,
    seats: NAMES.map((name, seat) => ({
      seat,
      name,
      isHero: seat === 4,
      stack: seat === 5 ? stacks : 30_000,
    })),
    meta: { id: 'sample-1', sessionId: 's1', mode: 'bots', startedAt: '2026-12-20T03:45:00.000Z' },
  };
  let s = createHand(config, { deck: stackDeck(config, holes, board) });
  for (const a of actions) {
    const r = applyAction(s, a);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
  return handHistory(s);
}

const f: Action = { type: 'fold' };
const k: Action = { type: 'check' };

// Hero (CO, seat 5 in the text) opens, the button calls, the big blind calls; Hero bets the turn and wins.
const HAND = sample(
  [
    f,
    f,
    { type: 'raise', to: 750 },
    { type: 'call', amount: 750 },
    f,
    { type: 'call', amount: 450 },
    k,
    k,
    k,
    k,
    { type: 'bet', amount: 1500 },
    { type: 'call', amount: 1500 },
    f,
    k,
    k,
  ],
  { 4: 'AhKh', 5: 'QsJs', 1: '7d6d' },
  'Kd8c3s2h4c',
);

describe('PokerStars-style text export', () => {
  it('PokerStars-style text export: blinds, seats, hole cards, actions per street, board, summary', () => {
    const text = toPokerStarsText(HAND);
    expect(text).toContain(
      "PokerMate Hand #sample-1: Hold'em No Limit (150/300) - 2026/12/20 03:45:00 UTC",
    );
    expect(text).toContain("Table 'PokerMate' 6-max Seat #6 is the button");
    expect(text).toContain('Seat 5: Hero (30000 in chips)');
    expect(text).toContain('Mei: posts small blind 150');
    expect(text).toContain('Wei: posts big blind 300');
    expect(text).toContain('Dealt to Hero [Ah Kh]');
    expect(text).toContain('Hero: raises 450 to 750');
    expect(text).toContain('Wei: calls 450');
    expect(text).toContain('*** FLOP *** [Kd 8c 3s]');
    expect(text).toContain('*** TURN *** [Kd 8c 3s] [2h]');
    expect(text).toContain('*** RIVER *** [Kd 8c 3s 2h] [4c]');
    expect(text).toContain('Hero: shows [Ah Kh] (a pair)');
    expect(text).toContain('Hero collected 5400 from pot');
    expect(text).toContain('Total pot 5400 | Rake 0');
    expect(text).toContain('Seat 5: Hero showed [Ah Kh] and won (5400)');
  });

  it('all-in amounts read as bets, raises or calls with "and is all-in"', () => {
    // The button has only 1,000 chips and shoves over Hero's open.
    const h = sample(
      [
        f,
        f,
        { type: 'raise', to: 750 },
        { type: 'allIn', to: 1000 },
        f,
        f,
        { type: 'call', amount: 250 },
      ],
      {},
      '',
      1_000,
    );
    const text = toPokerStarsText(h);
    expect(text).toContain('Jack: raises 250 to 1000 and is all-in');
    expect(text).toContain('Hero: calls 250');
    expect(text).toContain('*** RIVER ***');
  });

  it('exported text for a sample hand matches a stored reference file', () => {
    const expected = readFileSync(
      new URL('./fixtures/pokerstars-sample.txt', import.meta.url),
      'utf8',
    );
    expect(toPokerStarsText(HAND)).toBe(expected);
  });
});

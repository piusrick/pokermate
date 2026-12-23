import { describe, expect, it } from 'vitest';
import { createHand } from '../src/index';
import { positions } from '../src/positions';

const SEED = '0123456789abcdef0123456789abcdef';
const hand = (n: number, buttonSeat: number, tableSize = n) =>
  createHand(
    {
      tableSize,
      buttonSeat,
      seats: Array.from({ length: n }, (_, i) => ({
        seat: i,
        name: `p${i}`,
        isHero: false,
        stack: 10_000,
      })),
    },
    { seed: SEED },
  );

describe('position names', () => {
  it('heads-up: the button (who posts the small blind) is BTN, the other player BB', () => {
    expect(positions(hand(2, 0))).toEqual({ 0: 'BTN', 1: 'BB' });
  });

  it('6-max: UTG, HJ, CO, BTN, SB, BB clockwise from the first to act', () => {
    expect(positions(hand(6, 5))).toEqual({
      0: 'SB',
      1: 'BB',
      2: 'UTG',
      3: 'HJ',
      4: 'CO',
      5: 'BTN',
    });
  });

  it('8-max: UTG, UTG+1, LJ, HJ, CO, BTN after the blinds', () => {
    const eight = positions(hand(8, 7));
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((s) => eight[s])).toEqual([
      'SB',
      'BB',
      'UTG',
      'UTG+1',
      'LJ',
      'HJ',
      'CO',
      'BTN',
    ]);
  });

  it('9-max and 10-max use UTG+1, UTG+2, MP and LJ', () => {
    expect(Object.values(positions(hand(9, 0)))).toEqual(
      expect.arrayContaining(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
    );
    const ten = positions(hand(10, 9));
    expect([2, 3, 4, 5, 6, 7, 8, 9].map((s) => ten[s])).toEqual([
      'UTG',
      'UTG+1',
      'UTG+2',
      'MP',
      'LJ',
      'HJ',
      'CO',
      'BTN',
    ]);
  });

  it('short tables: 3 players are BTN, SB, BB; 4 players add UTG', () => {
    expect(positions(hand(3, 2))).toEqual({ 0: 'SB', 1: 'BB', 2: 'BTN' });
    expect(positions(hand(4, 3))).toEqual({ 0: 'SB', 1: 'BB', 2: 'UTG', 3: 'BTN' });
  });

  it('only players dealt in get a position, following the seats in play', () => {
    // Seats 0, 3 and 7 of a 9-seat table.
    const h = createHand(
      {
        tableSize: 9,
        buttonSeat: 7,
        seats: [0, 3, 7].map((seat) => ({ seat, name: `p${seat}`, isHero: false, stack: 10_000 })),
      },
      { seed: SEED },
    );
    expect(positions(h)).toEqual({ 0: 'SB', 3: 'BB', 7: 'BTN' });
  });
});

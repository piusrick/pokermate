import { describe, expect, it } from 'vitest';
import { createHand, handHistory } from '../src/index';
import { makeConfig, play, setup, stackDeck } from './helpers';

describe('dealing (Cards and dealing, rule 3)', () => {
  it('every seated, active player receives exactly two hole cards', () => {
    const s = setup({ stacks: [10000, 10000, 0, 10000], empty: [2] });
    expect(s.players.map((p) => p.seat)).toEqual([0, 1, 3]);
    for (const p of s.players) expect(p.hole).toHaveLength(2);
  });

  it('hole cards are dealt one at a time clockwise, starting left of the button', () => {
    const config = makeConfig({ stacks: [10000, 10000, 10000, 10000], button: 2 });
    const deck = stackDeck(config);
    const s = createHand(config, { deck });
    // Left of button 2 is seat 3, then 0, 1, 2.
    const order = [3, 0, 1, 2];
    order.forEach((seat, i) => {
      const p = s.players.find((x) => x.seat === seat)!;
      expect(p.hole[0]).toBe(deck[i]);
      expect(p.hole[1]).toBe(deck[i + 4]);
    });
  });

  it('no card appears twice across hole cards, board and burns', () => {
    const config = makeConfig({ stacks: [10000, 10000, 10000, 10000, 10000, 10000], burns: true });
    const s = play(
      createHand(config, { seed: '00112233445566778899aabbccddeeff' }),
      'c',
      'c',
      'c',
      'c',
      'c',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
      'x',
    );
    const h = handHistory(s);
    const all = [...Object.values(h.holeCards).flat(), ...h.board, ...h.burns];
    expect(all).toHaveLength(12 + 5 + 3);
    expect(new Set(all).size).toBe(all.length);
  });

  it('with burns on, one card is burned before the flop, turn and river and each burn is recorded', () => {
    const config = makeConfig({ stacks: [10000, 10000], burns: true });
    const deck = stackDeck(config, {}, 'AhKhQh 2c 3d');
    const s = play(createHand(config, { deck }), 'c', 'x', 'x', 'x', 'x', 'x', 'x', 'x');
    expect(s.board).toEqual(['Ah', 'Kh', 'Qh', '2c', '3d']);
    expect(s.burns).toEqual([deck[4], deck[8], deck[10]]);
  });

  it('with burns off, the board uses the next cards and no burns are recorded', () => {
    const config = makeConfig({ stacks: [10000, 10000] });
    const deck = stackDeck(config);
    const s = play(createHand(config, { deck }), 'c', 'x', 'x', 'x', 'x', 'x', 'x', 'x');
    expect(s.board).toEqual(deck.slice(4, 9));
    expect(s.burns).toEqual([]);
  });
});

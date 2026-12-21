import { describe, expect, it } from 'vitest';
import {
  applyAction,
  arrangeDeck,
  createHand,
  legalActions,
  parseCards,
  type HandConfig,
} from '../src';

const config = (burns = false): HandConfig => ({
  tableSize: 6,
  buttonSeat: 3,
  smallBlind: 150,
  bigBlind: 300,
  burns,
  seats: [0, 1, 2, 3, 4, 5].map((seat) => ({
    seat,
    name: `p${seat}`,
    isHero: seat === 0,
    stack: 30_000,
  })),
});

describe('arrangeDeck', () => {
  it('deals the chosen hole cards and board, filling the rest from an unused, fixed order', () => {
    for (const burns of [false, true]) {
      const c = config(burns);
      const deck = arrangeDeck(c, { 0: parseCards('As Kd') }, parseCards('Qh 7s 2c Td 3h'));
      expect(new Set(deck).size).toBe(52);
      const hand = createHand(c, { deck });
      expect(hand.players.find((p) => p.seat === 0)!.hole).toEqual(['As', 'Kd']);
      // Nobody else is dealt a card that was asked for.
      const others = hand.players.filter((p) => p.seat !== 0).flatMap((p) => p.hole);
      expect(others.some((x) => ['As', 'Kd', 'Qh', '7s', '2c', 'Td', '3h'].includes(x))).toBe(
        false,
      );
      // Everyone checks or calls down: the board is the one asked for.
      let s = hand;
      while (s.status === 'betting') {
        const legal = legalActions(s)!;
        const res = applyAction(
          s,
          legal.canCheck ? { type: 'check' } : { type: 'call', amount: legal.call!.amount },
        );
        if (!res.ok) throw new Error(res.error.message);
        s = res.state;
      }
      expect(s.board).toEqual(parseCards('Qh 7s 2c Td 3h'));
      // The same request gives the same deck (no randomness).
      expect(arrangeDeck(c, { 0: parseCards('As Kd') }, parseCards('Qh 7s 2c Td 3h'))).toEqual(
        deck,
      );
    }
  });

  it('refuses a card asked for twice', () => {
    expect(() => arrangeDeck(config(), { 0: parseCards('As Kd') }, parseCards('As 7s 2c'))).toThrow(
      RangeError,
    );
  });
});

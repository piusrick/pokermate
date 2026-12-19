import { describe, expect, it } from 'vitest';
import { RANKS, SUITS } from '@pokermate/shared';
import { cardToIndex, createDeck, indexToCard, parseCards } from '../src/index';
import { makeConfig, stackDeck } from './helpers';
import { createHand } from '../src/index';

describe('cards and deck (Cards and dealing, rule 1)', () => {
  it('createDeck returns 52 unique cards covering every rank and suit', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    for (const r of RANKS) for (const s of SUITS) expect(deck).toContain(`${r}${s}`);
  });

  it('card strings and indexes convert both ways', () => {
    for (const c of createDeck()) expect(indexToCard(cardToIndex(c))).toBe(c);
    expect(parseCards('As Kd')).toEqual(['As', 'Kd']);
    expect(parseCards('AsKd7c')).toEqual(['As', 'Kd', '7c']);
    expect(() => parseCards('Xx')).toThrow();
  });

  it('createHand uses a fresh 52-card deck for every hand', () => {
    const config = makeConfig({ stacks: [10000, 10000, 10000] });
    const a = createHand(config, { seed: '0123456789abcdef0011223344556677' });
    const b = createHand(config, { seed: '0123456789abcdef0011223344556677' });
    expect(a.deck).toHaveLength(52);
    expect(new Set(a.deck).size).toBe(52);
    // Each hand owns its own deck array; dealing one never touches the other.
    expect(a.deck).not.toBe(b.deck);
    expect(() => createHand(config, { deck: stackDeck(config).slice(0, 51) })).toThrow();
  });
});

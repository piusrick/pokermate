import { RANKS, SUITS, type Card, type Rank, type Suit } from '@pokermate/shared';

/** Card index 0..51: rank index * 4 + suit index (2s = 0, As = 48). */
export function cardToIndex(card: Card): number {
  const r = RANKS.indexOf(card[0] as Rank);
  const s = SUITS.indexOf(card[1] as Suit);
  if (r < 0 || s < 0 || card.length !== 2) throw new RangeError(`Not a card: ${card}`);
  return r * 4 + s;
}

export function indexToCard(index: number): Card {
  const r = RANKS[index >> 2];
  const s = SUITS[index & 3];
  if (!Number.isInteger(index) || index < 0 || index > 51 || !r || !s) {
    throw new RangeError(`Not a card index: ${index}`);
  }
  return `${r}${s}`;
}

export function isCard(value: string): value is Card {
  return value.length === 2 && RANKS.includes(value[0] as Rank) && SUITS.includes(value[1] as Suit);
}

/** A fresh, ordered 52-card deck. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(`${r}${s}`);
  return deck;
}

/** Parse "As Kd", "AsKd" or "As,Kd" into cards. */
export function parseCards(text: string): Card[] {
  const compact = text.replace(/[\s,]+/g, '');
  if (compact.length % 2 !== 0) throw new RangeError(`Cannot parse cards: ${text}`);
  const cards: Card[] = [];
  for (let i = 0; i < compact.length; i += 2) {
    const c = compact.slice(i, i + 2);
    if (!isCard(c)) throw new RangeError(`Not a card: ${c}`);
    cards.push(c);
  }
  return cards;
}

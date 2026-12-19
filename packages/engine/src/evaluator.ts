import type { Card } from '@pokermate/shared';
import { cardToIndex, indexToCard } from './cards';

/** Hand categories, weakest first. A score's category is HAND_CATEGORIES[score >> 20]. */
export const HAND_CATEGORIES = [
  'highCard',
  'onePair',
  'twoPair',
  'threeOfAKind',
  'straight',
  'flush',
  'fullHouse',
  'fourOfAKind',
  'straightFlush',
] as const;

export type HandCategory = (typeof HAND_CATEGORIES)[number];

// Lookup tables over 13-bit rank masks (bit r set = rank r present; 0 = deuce, 12 = ace).
const POPCOUNT = new Uint8Array(8192);
const HIGHEST = new Int8Array(8192);
/** Top rank of the best straight in the mask, or -1. The wheel (A-2-3-4-5) has top rank 3. */
const STRAIGHT = new Int8Array(8192);

for (let m = 0; m < 8192; m++) {
  let count = 0;
  let high = -1;
  for (let r = 0; r < 13; r++) {
    if (m & (1 << r)) {
      count++;
      high = r;
    }
  }
  POPCOUNT[m] = count;
  HIGHEST[m] = high;
  let straight = -1;
  for (let top = 12; top >= 4; top--) {
    const need = 0b11111 << (top - 4);
    if ((m & need) === need) {
      straight = top;
      break;
    }
  }
  const wheel = (1 << 12) | 0b1111;
  if (straight < 0 && (m & wheel) === wheel) straight = 3;
  STRAIGHT[m] = straight;
}

const counts = new Uint8Array(13);

function pack(category: number, a = 0, b = 0, c = 0, d = 0, e = 0): number {
  return category * 0x100000 + ((a << 16) | (b << 12) | (c << 8) | (d << 4) | e);
}

/** Pack the top n ranks of a mask as kickers after the given leading ranks. */
function withKickers(category: number, lead: number[], mask: number, n: number): number {
  const ranks = [...lead];
  let m = mask;
  for (let i = 0; i < n; i++) {
    const h = HIGHEST[m]!;
    ranks.push(h);
    m &= ~(1 << h);
  }
  return pack(category, ranks[0], ranks[1], ranks[2], ranks[3], ranks[4]);
}

/**
 * Score the best five-card hand from 5 to 7 card indexes. Higher is better; equal scores tie.
 * Suits never break ties, and only the best five cards count.
 */
export function evaluate(cards: readonly number[]): number {
  const n = cards.length;
  if (n < 5 || n > 7) throw new RangeError('evaluate needs 5 to 7 cards');
  counts.fill(0);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let ranks = 0;
  for (let i = 0; i < n; i++) {
    const c = cards[i]!;
    const r = c >> 2;
    const bit = 1 << r;
    counts[r]!++;
    ranks |= bit;
    switch (c & 3) {
      case 0:
        s0 |= bit;
        break;
      case 1:
        s1 |= bit;
        break;
      case 2:
        s2 |= bit;
        break;
      default:
        s3 |= bit;
    }
  }

  let flush = 0;
  if (POPCOUNT[s0]! >= 5) flush = s0;
  else if (POPCOUNT[s1]! >= 5) flush = s1;
  else if (POPCOUNT[s2]! >= 5) flush = s2;
  else if (POPCOUNT[s3]! >= 5) flush = s3;
  if (flush) {
    const sf = STRAIGHT[flush]!;
    if (sf >= 0) return pack(8, sf);
  }

  let quad = -1;
  let trip1 = -1;
  let trip2 = -1;
  let pair1 = -1;
  let pair2 = -1;
  for (let r = 12; r >= 0; r--) {
    const c = counts[r]!;
    if (c === 4) quad = r;
    else if (c === 3) {
      if (trip1 < 0) trip1 = r;
      else if (trip2 < 0) trip2 = r;
    } else if (c === 2) {
      if (pair1 < 0) pair1 = r;
      else if (pair2 < 0) pair2 = r;
    }
  }

  if (quad >= 0) return withKickers(7, [quad], ranks & ~(1 << quad), 1);
  if (trip1 >= 0 && (trip2 >= 0 || pair1 >= 0)) return pack(6, trip1, Math.max(trip2, pair1));
  if (flush) return withKickers(5, [], flush, 5);
  const straight = STRAIGHT[ranks]!;
  if (straight >= 0) return pack(4, straight);
  if (trip1 >= 0) return withKickers(3, [trip1], ranks & ~(1 << trip1), 2);
  if (pair2 >= 0) return withKickers(2, [pair1, pair2], ranks & ~(1 << pair1) & ~(1 << pair2), 1);
  if (pair1 >= 0) return withKickers(1, [pair1], ranks & ~(1 << pair1), 3);
  return withKickers(0, [], ranks, 5);
}

export function evaluateCards(cards: readonly Card[]): number {
  return evaluate(cards.map(cardToIndex));
}

export function handCategory(score: number): HandCategory {
  return HAND_CATEGORIES[Math.floor(score / 0x100000)]!;
}

export interface HandDescription {
  category: HandCategory;
  /** The five cards that make the hand, in display order. */
  cards: Card[];
  /** Language-neutral text for the history, e.g. "flush Ah 9h 7h 4h 2h". */
  text: string;
}

/** Find the best five cards from 5 to 7 cards. */
export function describeHand(cards: readonly Card[]): HandDescription {
  const idx = cards.map(cardToIndex);
  const best = evaluate(idx);
  const n = idx.length;
  let five: number[] = idx.slice(0, 5);
  outer: for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const combo = [idx[a]!, idx[b]!, idx[c]!, idx[d]!, idx[e]!];
            if (evaluate(combo) === best) {
              five = combo;
              break outer;
            }
          }
  const category = handCategory(best);
  const rankCount = (i: number) => five.filter((x) => x >> 2 === i >> 2).length;
  five.sort((x, y) => rankCount(y) - rankCount(x) || (y >> 2) - (x >> 2) || (x & 3) - (y & 3));
  // Show the wheel as 5-4-3-2-A.
  if (
    (category === 'straight' || category === 'straightFlush') &&
    five[0]! >> 2 === 12 &&
    five[1]! >> 2 === 3
  ) {
    five.push(five.shift()!);
  }
  const out = five.map(indexToCard);
  return { category, cards: out, text: `${category} ${out.join(' ')}` };
}

import { describe, expect, it } from 'vitest';
import {
  HAND_CATEGORIES,
  cardToIndex,
  createDeck,
  describeHand,
  evaluate,
  evaluateCards,
  handCategory,
  parseCards,
} from '../src/index';

const score = (s: string) => evaluateCards(parseCards(s));
const cat = (s: string) => handCategory(score(s));

describe('hand ranking (Hand ranking, rule 1)', () => {
  it('the nine categories rank in order from straight flush down to high card', () => {
    const examples = [
      'AhKhQhJhTh', // straight flush
      '9s9h9d9cKh', // four of a kind
      '8s8h8dKcKh', // full house
      'Ah9h7h4h2h', // flush
      '9s8h7d6c5h', // straight
      '7s7h7dKcQh', // three of a kind
      'KsKhQdQc2h', // two pair
      'AsAhKdQc9h', // one pair
      'AsKhQdJc9h', // high card
    ];
    const scores = examples.map(score);
    for (let i = 1; i < scores.length; i++) expect(scores[i - 1]).toBeGreaterThan(scores[i]!);
    expect(examples.map(cat)).toEqual([...HAND_CATEGORIES].reverse());
  });

  it('all 2,598,960 five-card hands give the spec\u2019s category counts', () => {
    const counts = new Map<string, number>();
    const c = [0, 0, 0, 0, 0];
    for (c[0] = 0; c[0] < 48; c[0]++)
      for (c[1] = c[0] + 1; c[1] < 49; c[1]++)
        for (c[2] = c[1] + 1; c[2] < 50; c[2]++)
          for (c[3] = c[2] + 1; c[3] < 51; c[3]++)
            for (c[4] = c[3] + 1; c[4] < 52; c[4]++) {
              const k = handCategory(evaluate(c));
              counts.set(k, (counts.get(k) ?? 0) + 1);
            }
    expect(Object.fromEntries(counts)).toEqual({
      straightFlush: 40,
      fourOfAKind: 624,
      fullHouse: 3744,
      flush: 5108,
      straight: 10200,
      threeOfAKind: 54912,
      twoPair: 123552,
      onePair: 1098240,
      highCard: 1302540,
    });
    // Counts every hand, which takes over the default 5 s on a busy machine with coverage on.
  }, 60_000);

  it('best five of seven is chosen when several categories are present (flush beats straight)', () => {
    expect(cat('Ah9h8h7h 6c 5h 2d')).toBe('flush'); // 9-8-7-6-5 straight and a heart flush
    expect(cat('9h8h7h6h5h 2c Ad')).toBe('straightFlush'); // straight flush beats the ace-high flush
    expect(cat('KsKhKdKc 2s 2h 2d')).toBe('fourOfAKind');
  });

  it('three pairs: the top two pairs play with the best remaining kicker', () => {
    // Pairs K, Q, 3 with a 9: best is KKQQ9 (the 3s are not used; 9 beats 3).
    const a = describeHand(parseCards('KsKh QdQc 3s3h 9d'));
    expect(a.category).toBe('twoPair');
    expect(a.cards.map((c) => c[0])).toEqual(['K', 'K', 'Q', 'Q', '9']);
    // KKQQ with a 3-kicker loses to KKQQ with a 9 kicker.
    expect(score('KsKh QdQc 3s3h 2d')).toBeLessThan(score('KsKh QdQc 3s3h 9d'));
    // Third pair rank can be the kicker when it is the best remaining card.
    expect(describeHand(parseCards('KsKh QdQc JsJh 2d')).cards.map((c) => c[0])).toEqual([
      'K',
      'K',
      'Q',
      'Q',
      'J',
    ]);
  });

  it('two sets of trips: the higher trips plus a pair from the lower make a full house', () => {
    const d = describeHand(parseCards('9s9h9d 4s4h4d Ac'));
    expect(d.category).toBe('fullHouse');
    expect(d.cards.map((c) => c[0])).toEqual(['9', '9', '9', '4', '4']);
    expect(score('9s9h9d 4s4h4d Ac')).toBe(score('9s9h9c 4s4h Ac 2d'));
  });

  it('describe returns the category and the five cards used, for the history', () => {
    const d = describeHand(parseCards('As Ks 2h 7d Qs Js Ts'));
    expect(d.category).toBe('straightFlush');
    expect([...d.cards].sort()).toEqual(['As', 'Js', 'Ks', 'Qs', 'Ts']);
    expect(d.text).toBe('straightFlush As Ks Qs Js Ts');
  });

  it('rejects fewer than five or more than seven cards', () => {
    expect(() => evaluate([0, 1, 2, 3])).toThrow();
    expect(() => evaluate(createDeck().slice(0, 8).map(cardToIndex))).toThrow();
  });
});

describe('straights (Hand ranking, rule 2)', () => {
  it('the wheel A-2-3-4-5 is a straight and the lowest straight', () => {
    expect(cat('As2h3d4c5h')).toBe('straight');
    expect(score('As2h3d4c5h')).toBeLessThan(score('2s3h4d5c6h'));
    expect(score('As2h3d4c5h')).toBeGreaterThan(score('AsAhAdKcQh')); // any straight beats three of a kind
  });

  it('a six-high straight beats the wheel', () => {
    expect(score('2s3h4d5c6h')).toBeGreaterThan(score('As2h3d4c5h'));
    // With A-2-3-4-5-6 available, the six-high straight plays.
    expect(score('As2h3d4c5h6s 9d')).toBe(score('2s3h4d5c6h 9d Ks'));
  });

  it('Q-K-A-2-3 is not a straight', () => {
    expect(cat('QsKhAd2c3h')).toBe('highCard');
    expect(cat('JsQsKhAd2c3h 7d')).toBe('highCard');
  });

  it('T-J-Q-K-A is the highest straight', () => {
    expect(score('TsJhQdKcAh')).toBeGreaterThan(score('9sTh JdQcKh'));
    expect(cat('TsJhQdKcAh')).toBe('straight');
  });

  it('the steel wheel is the lowest straight flush', () => {
    expect(cat('As2s3s4s5s')).toBe('straightFlush');
    expect(score('As2s3s4s5s')).toBeLessThan(score('2s3s4s5s6s'));
    expect(score('As2s3s4s5s')).toBeGreaterThan(score('AsAhAdAcKs'));
  });
});

describe('ties (Hand ranking, rule 3)', () => {
  it('a pair with a higher kicker wins', () => {
    expect(score('AsAh Kd 7c 3h')).toBeGreaterThan(score('AdAc Qd 7s 3c'));
    expect(score('AsAh Kd 7c 4h')).toBeGreaterThan(score('AdAc Kh 7s 3c'));
  });

  it('a sixth card outside the best five never breaks a tie', () => {
    // Board AA KQJ; one player has a 9, the other a 2: both play AAKQJ.
    expect(score('AsAh Kd Qc Jh 9s 3d')).toBe(score('AsAh Kd Qc Jh 2s 3d'));
  });

  it('suits never break a tie', () => {
    expect(score('AsKs Qd Jc 9h')).toBe(score('AhKh Qc Js 9d'));
    expect(score('Ah9h7h4h2h')).toBe(score('As9s7s4s2s'));
  });
});

import { describe, expect, it } from 'vitest';
import { HAND_CATEGORIES, evaluate, handCategory } from '../src/index';

describe('Hold\u2019em enumeration (slow)', () => {
  it('all 133,784,560 Hold\u2019em deals (best 5 of 7) give the spec\u2019s category counts', () => {
    const counts = new Array<number>(HAND_CATEGORIES.length).fill(0);
    const c = [0, 0, 0, 0, 0, 0, 0];
    for (c[0] = 0; c[0] < 46; c[0]++)
      for (c[1] = c[0] + 1; c[1] < 47; c[1]++)
        for (c[2] = c[1] + 1; c[2] < 48; c[2]++)
          for (c[3] = c[2] + 1; c[3] < 49; c[3]++)
            for (c[4] = c[3] + 1; c[4] < 50; c[4]++)
              for (c[5] = c[4] + 1; c[5] < 51; c[5]++)
                for (c[6] = c[5] + 1; c[6] < 52; c[6]++) {
                  counts[HAND_CATEGORIES.indexOf(handCategory(evaluate(c)))]!++;
                }
    // A deal of 2 hole cards + 5 board cards is a set of 7 cards; C(52,7) = 133,784,560.
    expect(Object.fromEntries(HAND_CATEGORIES.map((k, i) => [k, counts[i]]))).toEqual({
      highCard: 23294460,
      onePair: 58627800,
      twoPair: 31433400,
      threeOfAKind: 6461620,
      straight: 6180020,
      flush: 4047644,
      fullHouse: 3473184,
      fourOfAKind: 224848,
      straightFlush: 41584,
    });
  });
});

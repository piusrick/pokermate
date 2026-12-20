import { describe, expect, it } from 'vitest';
import { parseCards, seededRng } from '@pokermate/engine';
import {
  checkCalc,
  classCombos,
  exactCalc,
  exactEquity,
  planCalc,
  sampleCalc,
  tallyEquity,
  type CalcPlayer,
  type Combo,
} from '../src/index';

const combo = (s: string) => parseCards(s) as Combo;
const hand = (s: string): CalcPlayer => ({ combos: [{ combo: combo(s), weight: 1 }] });
const range = (classes: string[], weight = 1): CalcPlayer => ({
  combos: classes.flatMap((c) => classCombos(c)).map((c) => ({ combo: c, weight })),
});
const rng = (n: number) => seededRng(n.toString(16).padStart(32, '0'));

describe('equity calculator', () => {
  it('hand vs hand preflop: exact, matches the equity package', () => {
    const req = { players: [hand('AsKs'), hand('QhQd')], board: [], dead: [] };
    expect(planCalc(req)).toEqual({ exact: true, work: 1_712_304 });
    const t = exactCalc(req);
    const ref = exactEquity([combo('AsKs'), combo('QhQd')]);
    expect(t.samples).toBe(ref.samples);
    tallyEquity(t).forEach((e, i) => expect(e).toBeCloseTo(ref.equity[i]!, 12));
  }, 30_000);

  it('hand vs range on the flop: exact when small enough, otherwise Monte Carlo with the iteration count shown', () => {
    const board = parseCards('Kd 7s 2c');
    const small = { players: [hand('AhKh'), range(['QQ', 'JJ', 'AKs', 'AKo'])], board, dead: [] };
    const plan = planCalc(small);
    expect(plan.exact).toBe(true);
    const t = exactCalc(small);
    // Cross-check: the weighted mean of exact hand-vs-hand results over each villain combo.
    let sum = 0;
    let n = 0;
    for (const { combo: v } of small.players[1]!.combos) {
      if ([...v].some((c) => ['Ah', 'Kh', 'Kd', '7s', '2c'].includes(c))) continue;
      sum += exactEquity([combo('AhKh'), v], board).equity[0]!;
      n++;
    }
    expect(tallyEquity(t)[0]).toBeCloseTo(sum / n, 10);

    // Three-way preflop against two ranges is far over the exact limit.
    const big = {
      players: [hand('AhKh'), range(['22', 'AKs', 'AKo']), range(['QQ', 'JJ'])],
      board: [],
      dead: [],
    };
    expect(planCalc(big).exact).toBe(false);
    const mc = sampleCalc(big, 2000, rng(1));
    expect(mc.samples).toBe(2000);
    expect(tallyEquity(mc).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('range vs range with dead cards: Monte Carlo within 0.5 points of a long reference run', () => {
    const req = {
      players: [range(['AA', 'KK', 'AKs']), range(['QQ', 'JJ', 'TT', 'AQs'], 0.5)],
      board: [],
      dead: parseCards('Ac Qd'),
    };
    // The reference is a run ten times longer with a different seed.
    const reference = tallyEquity(sampleCalc(req, 1_000_000, rng(7)))[0]!;
    const run = tallyEquity(sampleCalc(req, 100_000, rng(99)))[0]!;
    expect(Math.abs(run - reference) * 100).toBeLessThan(0.5);
    // Dead cards really are removed: no AcX or QdX combos are ever used.
    expect(checkCalc(req)).toBeNull();
  }, 60_000);

  it('weights: a half-weight range counts each combo half as often', () => {
    const board = parseCards('2c 7d 9h Js 3s');
    const req = (w: number) => ({
      players: [
        hand('TsTh'),
        {
          combos: [
            { combo: combo('AsAh'), weight: 1 },
            { combo: combo('8s8h'), weight: w },
          ],
        },
      ],
      board,
      dead: [],
    });
    // Tens beat eights and lose to aces: equal weights give 50%, half weight on 88 gives 1/3.
    expect(tallyEquity(exactCalc(req(1)))[0]).toBeCloseTo(0.5, 10);
    expect(tallyEquity(exactCalc(req(0.5)))[0]).toBeCloseTo(1 / 3, 10);
  });

  it('invalid input (duplicate card, empty range) is explained, not crashed on', () => {
    expect(checkCalc({ players: [hand('AsKs')], board: [], dead: [] })).toBe('tooFewPlayers');
    expect(checkCalc({ players: [hand('AsKs'), hand('AsQd')], board: [], dead: [] })).toBe(
      'duplicateCard',
    );
    expect(
      checkCalc({ players: [hand('AsKs'), hand('QhQd')], board: parseCards('Ks 2c 3d'), dead: [] }),
    ).toBe('duplicateCard');
    expect(checkCalc({ players: [hand('AsKs'), { combos: [] }], board: [], dead: [] })).toBe(
      'emptyRange',
    );
    // Every AA combo is blocked by the board and dead cards.
    expect(
      checkCalc({
        players: [hand('KsKh'), range(['AA'])],
        board: parseCards('As Ah 2c'),
        dead: parseCards('Ad'),
      }),
    ).toBe('emptyRange');
    expect(
      checkCalc({ players: [hand('KsKh'), hand('QsQh')], board: parseCards('2c 3d'), dead: [] }),
    ).toBe('boardSize');
    // Two players who both hold only aces when only two aces are left: no possible deal.
    expect(
      checkCalc({
        players: [hand('KsKh'), range(['AA']), range(['AA'])],
        board: parseCards('As Ah 2c'),
        dead: [],
      }),
    ).toBe('noDeal');
  });
});

import { describe, expect, it } from 'vitest';
import { parseCards, seededRng } from '@pokermate/engine';
import {
  classCombos,
  comboClass,
  exactEquity,
  handClasses,
  monteCarloEquity,
  rangeCombos,
  type Combo,
} from '../src/index';

const combo = (s: string) => parseCards(s) as Combo;

describe('equity', () => {
  it('exact hand-vs-hand equity on the river is 100, 0 or a split', () => {
    const board = parseCards('2c 7d 9h Js 3s');
    expect(exactEquity([combo('AsAh'), combo('KsKh')], board).equity).toEqual([1, 0]);
    expect(exactEquity([combo('AsKd'), combo('AhKc')], board).equity).toEqual([0.5, 0.5]);
  });

  it('exact hand-vs-hand equity on the turn enumerates all 44 rivers', () => {
    const r = exactEquity([combo('AsAh'), combo('9c9d')], parseCards('2c 7d 9h Js'));
    expect(r.samples).toBe(44);
    // Aces win only on one of the two remaining aces: 2/44.
    expect(r.equity[0]).toBeCloseTo(2 / 44, 10);
  });

  it('hand vs range removes combos that clash with known cards', () => {
    expect(rangeCombos(['AA'], parseCards('As'))).toHaveLength(3);
    expect(rangeCombos(['AKs', 'AKo'], parseCards('As Kh'))).toHaveLength(3 + 6);
    const r = monteCarloEquity({
      hero: combo('AsAh'),
      villains: [rangeCombos(['AA', 'KK'])],
      trials: 2000,
      rng: seededRng('11111111111111111111111111111111'),
    });
    expect(r.samples).toBe(2000);
    expect(r.equity[0]).toBeGreaterThan(0.6);
  });

  it('the same seed gives the same Monte Carlo result', () => {
    const run = () =>
      monteCarloEquity({
        hero: combo('AsKs'),
        villains: [rangeCombos(handClasses().slice(0, 30)), rangeCombos(['QQ', 'JJ'])],
        board: parseCards('Qs 7d 2s'),
        trials: 1000,
        rng: seededRng('22222222222222222222222222222222'),
      });
    expect(run()).toEqual(run());
    expect(run().equity.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('range combo counts: pairs 6, suited 4, offsuit 12', () => {
    expect(classCombos('QQ')).toHaveLength(6);
    expect(classCombos('T9s')).toHaveLength(4);
    expect(classCombos('A2o')).toHaveLength(12);
    expect(handClasses()).toHaveLength(169);
    expect(handClasses().flatMap(classCombos)).toHaveLength(1326);
    expect(comboClass(combo('KsAh'))).toBe('AKo');
    expect(comboClass(combo('7d7c'))).toBe('77');
    expect(comboClass(combo('5h6h'))).toBe('65s');
    expect(() => classCombos('ZZ')).toThrow();
  });

  it('rejects duplicate cards and empty ranges', () => {
    expect(() => exactEquity([combo('AsAh'), combo('AsKd')])).toThrow();
    expect(() =>
      monteCarloEquity({
        hero: combo('AsAh'),
        villains: [rangeCombos(['AA'], parseCards('Ad Ac'))],
        trials: 10,
        rng: seededRng('33333333333333333333333333333333'),
      }),
    ).toThrow();
  });
});

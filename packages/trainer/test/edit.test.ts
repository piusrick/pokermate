import { describe, expect, it } from 'vitest';
import {
  actionRange,
  applyActionRange,
  freqsFor,
  packFromJson,
  packToJson,
  paintCell,
  parseRange,
  playedCombos,
  validatePack,
  writeRange,
  type RangeChart,
  type RangePack,
} from '../src';
import starter from '../../../data/ranges/starter-6max-100bb.json';

const empty: RangeChart = {
  id: 'x',
  name: 'Test',
  spot: { tableSize: 6, heroPos: 'BTN', stackBb: 100, actionBefore: '' },
  cells: [],
  source: 'owner',
};

describe('range editing', () => {
  it('painting sets the action frequency; the rest folds; frequencies add up to 1', () => {
    let c = paintCell(empty, 'AKs', 'raise', 1);
    expect(freqsFor(c, 'AKs')).toEqual({ raise: 1 });
    c = paintCell(c, 'AKs', 'call', 0.25);
    expect(freqsFor(c, 'AKs')).toEqual({ call: 0.25, raise: 0.75 });
    c = paintCell(c, 'KQo', 'raise', 0.5);
    expect(freqsFor(c, 'KQo')).toEqual({ raise: 0.5, fold: 0.5 });
    c = paintCell(c, 'KQo', 'raise', 0);
    expect(c.cells.find((x) => x.hand === 'KQo')).toBeUndefined();
    expect(validatePack({ ...(starter as object), charts: [c] }).ok).toBe(true);
  });

  it('combo count and percentage update as cells are painted', () => {
    let c = paintCell(empty, 'AA', 'raise', 1);
    expect(playedCombos(c)).toEqual({ combos: 6, percent: 0.5 });
    c = paintCell(c, 'AKo', 'raise', 0.5);
    expect(playedCombos(c).combos).toBe(12);
  });

  it('text import and export of one action round-trips', () => {
    const parsed = parseRange('AA,AKs,KQo:0.5,T9s-65s');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const c = applyActionRange(empty, 'raise', parsed.range);
    const text = writeRange(actionRange(c, 'raise'));
    const again = parseRange(text);
    expect(again.ok && [...again.range].sort()).toEqual([...parsed.range].sort());
    expect(freqsFor(c, 'KQo')).toEqual({ raise: 0.5, fold: 0.5 });
  });

  it('range pack export then import gives the same pack', () => {
    const pack = starter as unknown as RangePack;
    const edited: RangePack = {
      ...pack,
      charts: pack.charts.map((ch, i) => (i === 0 ? paintCell(ch, '72o', 'raise', 0.35) : ch)),
    };
    const back = packFromJson(packToJson(edited));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.pack).toEqual(edited);
  });
});

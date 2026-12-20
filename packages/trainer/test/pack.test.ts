import { describe, expect, it } from 'vitest';
import starter from '../../../data/ranges/starter-6max-100bb.json';
import { freqsFor, packFromJson, packToJson, validatePack, type RangePack } from '../src/pack';
import { rangePercent } from '../src/ranges';

const pack = starter as unknown as RangePack;

describe('range packs', () => {
  it('range pack JSON validates; an invalid pack is refused with a reason', () => {
    expect(validatePack(starter).ok).toBe(true);
    const broken = (patch: (p: RangePack) => void) => {
      const copy = structuredClone(pack);
      patch(copy);
      const r = validatePack(copy);
      return r.ok ? '' : r.error;
    };
    expect(broken((p) => (p.charts[0]!.cells[0]!.freqs = { raise: 0.7 }))).toMatch(
      /do not add up to 1 in chart "rfi-UTG"/,
    );
    expect(broken((p) => (p.charts[0]!.cells[0]!.hand = 'AXs'))).toMatch(
      /hand is not valid in chart "rfi-UTG"/,
    );
    expect(broken((p) => (p.charts[1]!.id = 'rfi-UTG'))).toMatch(/share the id/);
    expect(broken((p) => (p.charts[0]!.spot.actionBefore = 'limp:UTG'))).toMatch(
      /spot is not valid/,
    );
    expect(broken((p) => p.charts[0]!.cells.push({ ...p.charts[0]!.cells[0]! }))).toMatch(
      /appears twice/,
    );
    expect(packFromJson('{not json').ok).toBe(false);
  });

  it('range pack survives export then import unchanged', () => {
    const r = packFromJson(packToJson(pack));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pack).toEqual(pack);
  });

  it('starter pack: opening ranges widen from UTG to the button; hands not listed fold', () => {
    const open = (id: string) => {
      const chart = pack.charts.find((c) => c.id === id)!;
      return rangePercent(new Map(chart.cells.map((c) => [c.hand, c.freqs.raise ?? 0])));
    };
    expect(open('rfi-UTG')).toBeLessThan(open('rfi-HJ'));
    expect(open('rfi-HJ')).toBeLessThan(open('rfi-CO'));
    expect(open('rfi-CO')).toBeLessThan(open('rfi-BTN'));
    expect(open('rfi-UTG')).toBeGreaterThan(12);
    expect(open('rfi-BTN')).toBeLessThan(55);
    const utg = pack.charts.find((c) => c.id === 'rfi-UTG')!;
    expect(freqsFor(utg, 'AA')).toEqual({ raise: 1 });
    expect(freqsFor(utg, '72o')).toEqual({ fold: 1 });
    expect(pack.name).toContain('not GTO');
  });
});

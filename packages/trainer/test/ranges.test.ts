import { describe, expect, it } from 'vitest';
import {
  combosOf,
  combosLeft,
  gridClasses,
  parseRange,
  rangeCombos,
  rangePercent,
  writeRange,
} from '../src/ranges';

describe('ranges', () => {
  it('13 x 13 grid: pairs on the diagonal, suited above, offsuit below, 169 classes', () => {
    const g = gridClasses();
    expect(g).toHaveLength(13);
    expect(g.flat()).toHaveLength(169);
    expect(new Set(g.flat()).size).toBe(169);
    expect(g[0]![0]).toBe('AA');
    expect(g[0]![1]).toBe('AKs');
    expect(g[1]![0]).toBe('AKo');
    expect(g[12]![12]).toBe('22');
    expect(g[3]![8]).toBe('J6s');
    expect(g[8]![3]).toBe('J6o');
  });

  it('combo counts: pair 6, suited 4, offsuit 12; full grid 1,326', () => {
    expect(combosOf('QQ')).toHaveLength(6);
    expect(combosOf('T9s')).toHaveLength(4);
    expect(combosOf('A2o')).toHaveLength(12);
    const all = gridClasses()
      .flat()
      .flatMap((c) => combosOf(c));
    expect(all).toHaveLength(1326);
    expect(new Set(all.map((p) => [...p].sort().join(''))).size).toBe(1326);
  });

  it('text format parses AA, AKs, KQo:0.5, T9s-65s, 22+, A2s+ and KTo+', () => {
    const r = parseRange('AA, AKs, KQo:0.5, T9s-65s, 99+, A9s+, KTo+, TT-88, AJ');
    const half = parseRange('KQo:0.5');
    expect(half.ok && half.range.get('KQo')).toBe(0.5);
    if (!r.ok) throw new Error(r.error);
    const w = r.range;
    expect(w.get('AA')).toBe(1);
    expect(w.get('AKs')).toBe(1);
    expect(['T9s', '98s', '87s', '76s', '65s'].every((c) => w.get(c) === 1)).toBe(true);
    expect(w.has('54s')).toBe(false);
    expect(['99', 'TT', 'JJ', 'QQ', 'KK'].every((c) => w.get(c) === 1)).toBe(true);
    expect(w.has('88')).toBe(true); // from TT-88
    expect(w.has('77')).toBe(false);
    expect(['A9s', 'ATs', 'AJs', 'AQs'].every((c) => w.get(c) === 1)).toBe(true);
    expect(w.has('A8s')).toBe(false);
    expect(['KTo', 'KJo'].every((c) => w.get(c) === 1)).toBe(true);
    expect(w.get('KQo')).toBe(1); // a later item overrides an earlier one (KTo+ includes KQo)
    expect(w.has('K9o')).toBe(false);
    expect(w.get('AJs')).toBe(1);
    expect(w.get('AJo')).toBe(1); // "AJ" means both
    const all = parseRange('22+, A2s+');
    if (!all.ok) throw new Error(all.error);
    expect(all.range.size).toBe(13 + 12);
  });

  it('text format round-trips: parse then write gives the same range', () => {
    const texts = [
      '22+, A2s+, K9s+, QTs+, JTs, T9s, 98s, ATo+, KJo+',
      'QQ+, AKs, AKo, A5s:0.5, A4s:0.25',
      'TT-55, A9s-A6s, KQo:0.75, 76s',
      '',
    ];
    for (const text of texts) {
      const a = parseRange(text);
      if (!a.ok) throw new Error(a.error);
      const written = writeRange(a.range);
      const b = parseRange(written);
      if (!b.ok) throw new Error(b.error);
      expect(b.range).toEqual(a.range);
    }
    // Compact output for common shapes.
    const r = parseRange('22+, A2s+, KTo+');
    if (!r.ok) throw new Error(r.error);
    expect(writeRange(r.range)).toBe('22+, A2s+, KTo+');
  });

  it('invalid text gives a clear error naming the bad part', () => {
    for (const [text, bad] of [
      ['AA, AXs', 'AXs'],
      ['KQo:1.5', 'KQo:1.5'],
      ['T9s-A5s', 'T9s-A5s'],
      ['AAs', 'AAs'],
      ['KK, 72x', '72x'],
    ] as const) {
      const r = parseRange(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain(bad);
    }
  });

  it('card removal: AK combos left on a K-high board', () => {
    expect(combosLeft('AKs', ['Kh', '7d', '2c'])).toBe(3);
    expect(combosLeft('AKo', ['Kh', '7d', '2c'])).toBe(9);
    expect(combosLeft('KK', ['Kh', '7d', '2c'])).toBe(3);
    expect(combosLeft('AA', ['Kh', '7d', '2c'])).toBe(6);
  });

  it('range percentage of all hands matches the combo count', () => {
    const r = parseRange('AA, AKs, KQo:0.5');
    if (!r.ok) throw new Error(r.error);
    expect(rangeCombos(r.range)).toBe(6 + 4 + 6);
    expect(rangePercent(r.range)).toBeCloseTo((16 / 1326) * 100, 6);
  });
});

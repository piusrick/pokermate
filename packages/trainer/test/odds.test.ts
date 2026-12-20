import { describe, expect, it } from 'vitest';
import type { Card } from '@pokermate/shared';
import { seededRng } from '@pokermate/engine';
import {
  combosLeftAny,
  countOuts,
  gradeOdds,
  hitChance,
  ODDS_DRILLS,
  oddsAnswer,
  oddsQuestion,
  potOddsPercent,
} from '../src';

const rng = () => {
  const r = seededRng('00112233445566778899aabbccddeeff');
  return () => r.nextUint32() / 2 ** 32;
};
const cards = (s: string) => s.split(' ') as Card[];
const hole = (s: string) => cards(s) as [Card, Card];

describe('odds drills', () => {
  it("outs: clean outs exclude cards that also improve an opponent's likely better hand", () => {
    // Open-ended straight draw on a two-tone board: 8 straight outs, 2 of them complete the flush.
    const oesd = countOuts(hole('9c 8d'), cards('7h 6h 2s'));
    expect(oesd.outs.filter((c) => c[0] === 'T' || c[0] === '5')).toHaveLength(8);
    expect(oesd.clean).not.toContain('Th');
    expect(oesd.clean).not.toContain('5h');
    expect(oesd.clean.filter((c) => c[0] === 'T' || c[0] === '5')).toHaveLength(6);
    // Nut flush draw: 9 flush outs; 2h pairs the board (a full house is possible), so 8 are clean.
    const fd = countOuts(hole('Ah Kh'), cards('9h 5h 2c'));
    expect(fd.outs.filter((c) => c[1] === 'h')).toHaveLength(9);
    expect(fd.clean.filter((c) => c[1] === 'h')).toHaveLength(8);
    expect(fd.clean).not.toContain('2h');
    const other = countOuts(hole('Ah Kh'), cards('9h 5h 7c'));
    expect(other.outs).toContain('7h');
    expect(other.clean).not.toContain('7h');
    expect(other.clean).toContain('2h');
    // Overcards that only make one pair do not count.
    expect(countOuts(hole('Ac Kd'), cards('9h 5s 2c')).outs).toHaveLength(0);
  });

  it('pot odds: call / (pot before call + call)', () => {
    // Pot 1,000, bet 500: pot before the call is 1,500; 500 / 2,000 = 25%.
    expect(potOddsPercent(1500, 500)).toBe(25);
    expect(potOddsPercent(2000, 1000)).toBeCloseTo(33.333, 2);
    const q = { drill: 'potOdds' as const, pot: 1500, bet: 500 };
    expect(gradeOdds(q, 26).correct).toBe(true);
    expect(gradeOdds(q, 33).correct).toBe(false);
  });

  it('equity drill: answer within 5 points is correct, using exact equity', () => {
    // AA vs KK on a blank flop: exact enumeration.
    const q = {
      drill: 'equity' as const,
      hero: hole('As Ad'),
      board: cards('7c 4h 2d'),
      villain: { hand: hole('Ks Kd') },
    };
    const exact = oddsAnswer(q).expected;
    expect(exact).toBeGreaterThan(89);
    expect(exact).toBeLessThan(93);
    expect(gradeOdds(q, Math.round(exact) - 5).correct).toBe(true);
    expect(gradeOdds(q, Math.round(exact) - 7).correct).toBe(false);
    // Against a range, every combo counts once.
    const r = { ...q, villain: { rangeId: 'kk-qq', classes: ['KK', 'QQ'] } };
    expect(oddsAnswer(r).expected).toBeCloseTo(exact, 0);
  });

  it('rule of 2 and 4 shows the shortcut and the exact figure', () => {
    const flop = gradeOdds({ drill: 'rule24', outs: 9, street: 'flop' }, 36);
    expect(flop.shortcut).toBe(36);
    expect(flop.expected).toBeCloseTo(hitChance(9, 47, 2), 6);
    expect(flop.expected).toBeCloseTo(34.97, 1);
    expect(flop.correct).toBe(true);
    const turn = gradeOdds({ drill: 'rule24', outs: 9, street: 'turn' }, 18);
    expect(turn.shortcut).toBe(18);
    expect(turn.expected).toBeCloseTo(19.57, 1);
    expect(gradeOdds({ drill: 'rule24', outs: 9, street: 'turn' }, 30).correct).toBe(false);
  });

  it('combinations question answers match card removal counts', () => {
    // AK on a K-high board: 3 kings left x 4 aces = 12 (3 suited, 9 offsuit).
    expect(combosLeftAny('AK', cards('Kd 7c 2h'))).toBe(12);
    expect(combosLeftAny('AKs', cards('Kd 7c 2h'))).toBe(3);
    expect(combosLeftAny('KK', cards('Kd 7c 2h'))).toBe(3);
    expect(gradeOdds({ drill: 'combos', hand: 'AK', board: cards('Kd 7c 2h') }, 12).correct).toBe(
      true,
    );
  });

  it('every drill makes valid questions with a finite answer', () => {
    const r = rng();
    const ranges = [{ id: 'top', classes: ['AA', 'KK', 'QQ', 'AKs', 'AKo'] }];
    for (const d of ODDS_DRILLS)
      for (let i = 0; i < 10; i++) {
        const q = oddsQuestion(d, r, ranges);
        expect(q.drill).toBe(d);
        const { expected } = oddsAnswer(q);
        expect(Number.isFinite(expected)).toBe(true);
        if (d === 'outs') expect(expected).toBeGreaterThanOrEqual(4);
      }
  });
});

import { describe, expect, it } from 'vitest';
import starter from '../../../data/ranges/starter-6max-100bb.json';
import type { RangeChart, RangePack } from '../src/pack';
import {
  accuracy,
  borderlineScore,
  dealHand,
  gradeAnswer,
  isFinished,
  record,
  startProgress,
} from '../src/preflopDrill';
import { ALL_CLASSES, classOf, comboCount } from '../src/ranges';
import { dueItems, onRight, onWrong } from '../src/repetition';

const pack = starter as unknown as RangePack;
const chartOf = (id: string) => pack.charts.find((c) => c.id === id)!;

/** A small seeded random source (mulberry32) so the tests are repeatable. */
function rng(seed = 1) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mixed: RangeChart = {
  id: 'test',
  name: 'test',
  source: 'owner',
  spot: { tableSize: 6, heroPos: 'BTN', stackBb: 100, actionBefore: '' },
  cells: [
    { hand: 'AA', freqs: { raise: 1 } },
    { hand: 'A5s', freqs: { raise: 0.6, fold: 0.4 } },
    { hand: 'KQo', freqs: { raise: 0.8, call: 0.2 } },
  ],
};

describe('preflop drill', () => {
  it('a dealt hand always belongs to the spot (no impossible deals)', () => {
    const r = rng(7);
    for (let i = 0; i < 2000; i++) {
      const d = dealHand(chartOf('rfi-CO'), r);
      expect(d.cards[0]).not.toBe(d.cards[1]);
      expect(classOf(d.cards[0], d.cards[1])).toBe(d.hand);
      expect(ALL_CLASSES).toContain(d.hand);
    }
  });

  it('borderline weighting deals mixed and edge hands more often; weight 0 deals uniformly', () => {
    const chart = chartOf('rfi-UTG');
    const share = (borderline: number) => {
      const r = rng(3);
      let edge = 0;
      const n = 20_000;
      for (let i = 0; i < n; i++)
        if (borderlineScore(chart, dealHand(chart, r, borderline).hand)) edge++;
      return edge / n;
    };
    const natural =
      ALL_CLASSES.filter((c) => borderlineScore(chart, c)).reduce((a, c) => a + comboCount(c), 0) /
      1326;
    expect(share(0)).toBeCloseTo(natural, 1);
    expect(share(1)).toBeGreaterThan(share(0) + 0.15);
    expect(borderlineScore(chart, '72o')).toBe(0);
    expect(borderlineScore(chart, 'AA')).toBe(0);
    expect(borderlineScore(mixed, 'A5s')).toBe(1);
  });

  it('pure strategy: the right action is correct, anything else is wrong', () => {
    expect(gradeAnswer(mixed, 'AA', 'raise').grade).toBe(true);
    expect(gradeAnswer(mixed, 'AA', 'call').grade).toBe(false);
    expect(gradeAnswer(mixed, '72o', 'fold').grade).toBe(true);
    expect(gradeAnswer(mixed, '72o', 'raise')).toMatchObject({ grade: false, best: 'fold' });
  });

  it('mixed strategy: an action at or above 25% is correct, below is "inaccurate"', () => {
    expect(gradeAnswer(mixed, 'A5s', 'raise').grade).toBe(true);
    expect(gradeAnswer(mixed, 'A5s', 'fold').grade).toBe(true);
    expect(gradeAnswer(mixed, 'A5s', 'call').grade).toBe(false);
    expect(gradeAnswer(mixed, 'KQo', 'call').grade).toBe('inaccurate');
    expect(gradeAnswer(mixed, 'KQo', 'call', 0.2).grade).toBe(true);
    expect(gradeAnswer(mixed, 'KQo', 'raise')).toMatchObject({
      grade: true,
      best: 'raise',
      freqs: { raise: 0.8, call: 0.2 },
    });
  });

  it('Quick 20 ends after 20; Timed counts a timeout as wrong; Endless keeps going', () => {
    let q = startProgress('quick20');
    for (let i = 0; i < 19; i++) q = record(q, true);
    expect(isFinished(q)).toBe(false);
    q = record(q, 'inaccurate');
    expect(isFinished(q)).toBe(true);
    expect(q).toMatchObject({ asked: 20, correct: 19, inaccurate: 1, bestStreak: 19, streak: 0 });
    expect(accuracy(q)).toBe(95);
    expect(gradeAnswer(mixed, 'AA', null).grade).toBe(false);
    let t = record(startProgress('timed'), gradeAnswer(mixed, 'AA', null).grade);
    expect(t.correct).toBe(0);
    for (let i = 0; i < 19; i++) t = record(t, true);
    expect(isFinished(t)).toBe(true);
    let e = startProgress('endless');
    for (let i = 0; i < 500; i++) e = record(e, true);
    expect(isFinished(e)).toBe(false);
  });

  it('Mistakes Only serves only queued hands', () => {
    const now = 1_000_000;
    const base = (id: string) => ({ id, drill: 'preflop', promptRef: id });
    const queue = [
      onWrong(undefined, base('rfi-UTG|A5o'), now - 120_000),
      onWrong(undefined, base('rfi-CO|K9o'), now - 30_000), // not due for another 30 seconds
    ];
    expect(dueItems(queue, now).map((q) => q.id)).toEqual(['rfi-UTG|A5o']);
    let m = startProgress('mistakes');
    expect(isFinished(m, dueItems(queue, now).length)).toBe(false);
    m = record(m, true);
    expect(isFinished(m, 0)).toBe(true);
  });

  it('spaced repetition: a wrong answer comes back sooner and leaves after three right answers', () => {
    const now = 0;
    let item = onWrong(undefined, { id: 'x', drill: 'preflop', promptRef: 'rfi-UTG|A5o' }, now);
    expect(item.dueAt).toBe(60_000);
    let t = item.dueAt;
    const gaps: number[] = [];
    for (let i = 0; i < 2; i++) {
      const next = onRight(item, t)!;
      gaps.push(next.dueAt - t);
      t = next.dueAt;
      item = next;
    }
    expect(gaps[1]).toBeGreaterThan(gaps[0]!);
    expect(onRight(item, t)).toBeNull();
    // A mistake on the way resets the streak and brings it back within a minute.
    const again = onWrong(item, item, t);
    expect(again.streak).toBe(0);
    expect(again.dueAt - t).toBe(60_000);
  });
});

import type { Card } from '@pokermate/shared';
import { freqsFor, type ChartAction, type RangeChart } from './pack';
import { ALL_CLASSES, combosOf, comboCount, gridClasses, type HandClass } from './ranges';

export type Rng = () => number;

/** Most frequent action per hand, and whether the hand is mixed; cached per chart. */
const topCache = new WeakMap<RangeChart, Map<HandClass, { best: string; mixed: boolean }>>();
function tops(chart: RangeChart) {
  let m = topCache.get(chart);
  if (!m) {
    m = new Map();
    for (const h of ALL_CLASSES) {
      let best = 'fold';
      let max = -1;
      for (const [a, v] of Object.entries(freqsFor(chart, h)))
        if ((v ?? 0) > max) [best, max] = [a, v ?? 0];
      m.set(h, { best, mixed: max < 1 });
    }
    topCache.set(chart, m);
  }
  return m;
}

const GRID = gridClasses();
const NEIGHBOURS = new Map<HandClass, HandClass[]>(
  GRID.flatMap((row, i) =>
    row.map((h, j) => [
      h,
      [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].flatMap(([di, dj]) => GRID[i + di!]?.[j + dj!] ?? []),
    ]),
  ),
);

/** How "borderline" a hand is in a chart: 1 for mixed hands or hands next to a different action on the grid, else 0. */
export function borderlineScore(chart: RangeChart, hand: HandClass): number {
  const t = tops(chart);
  const me = t.get(hand)!;
  if (me.mixed) return 1;
  return NEIGHBOURS.get(hand)!.some((n) => t.get(n)!.best !== me.best) ? 1 : 0;
}

const weightCache = new WeakMap<RangeChart, Map<number, Map<HandClass, number>>>();

/**
 * Dealing weights for every hand class: real combo counts, boosted for borderline hands.
 * `borderline` 0 deals as a real deck would; 1 (the default) makes borderline hands about 4 times as likely.
 */
export function dealWeights(chart: RangeChart, borderline = 1): Map<HandClass, number> {
  let byLevel = weightCache.get(chart);
  if (!byLevel) weightCache.set(chart, (byLevel = new Map()));
  let w = byLevel.get(borderline);
  if (!w) {
    w = new Map(
      ALL_CLASSES.map((c) => [c, comboCount(c) * (1 + 3 * borderline * borderlineScore(chart, c))]),
    );
    byLevel.set(borderline, w);
  }
  return w;
}

export interface Deal {
  hand: HandClass;
  cards: [Card, Card];
}

/** Deal the hero a hand for a spot. */
export function dealHand(chart: RangeChart, rng: Rng, borderline = 1): Deal {
  const weights = dealWeights(chart, borderline);
  let total = 0;
  for (const w of weights.values()) total += w;
  let x = rng() * total;
  let hand: HandClass = ALL_CLASSES[0]!;
  for (const [c, w] of weights) {
    hand = c;
    if ((x -= w) < 0) break;
  }
  const combos = combosOf(hand);
  return { hand, cards: combos[Math.floor(rng() * combos.length)]! };
}

export type Grade = true | false | 'inaccurate';

export interface GradeResult {
  grade: Grade;
  freqs: Partial<Record<ChartAction, number>>;
  /** The most frequent action. */
  best: ChartAction;
}

/** Default: an action played at least 25% of the time counts as correct in a mixed spot. */
export const DEFAULT_THRESHOLD = 0.25;

/** Grade an answer: pure spots are right or wrong; mixed spots use the threshold. `null` (timed out) is wrong. */
export function gradeAnswer(
  chart: RangeChart,
  hand: HandClass,
  answer: ChartAction | null,
  threshold = DEFAULT_THRESHOLD,
): GradeResult {
  const freqs = freqsFor(chart, hand);
  let best: ChartAction = 'fold';
  let max = -1;
  for (const [a, v] of Object.entries(freqs) as [ChartAction, number][])
    if (v > max) [best, max] = [a, v];
  const f = answer ? (freqs[answer] ?? 0) : 0;
  const grade: Grade =
    answer === null || f === 0
      ? false
      : max >= 1
        ? answer === best
        : f >= threshold
          ? true
          : 'inaccurate';
  return { grade, freqs, best };
}

export type DrillMode = 'quick20' | 'timed' | 'endless' | 'mistakes';

export interface DrillProgress {
  mode: DrillMode;
  asked: number;
  correct: number;
  inaccurate: number;
  streak: number;
  bestStreak: number;
}

export const startProgress = (mode: DrillMode): DrillProgress => ({
  mode,
  asked: 0,
  correct: 0,
  inaccurate: 0,
  streak: 0,
  bestStreak: 0,
});

/** Count one answer. */
export function record(p: DrillProgress, grade: Grade): DrillProgress {
  const streak = grade === true ? p.streak + 1 : 0;
  return {
    ...p,
    asked: p.asked + 1,
    correct: p.correct + (grade === true ? 1 : 0),
    inaccurate: p.inaccurate + (grade === 'inaccurate' ? 1 : 0),
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
  };
}

/** Is the drill over? Quick 20 stops at 20; Timed at 20 too (each question has its own clock); Mistakes Only when the queue is empty. */
export function isFinished(p: DrillProgress, queueLeft = Infinity): boolean {
  if (p.mode === 'quick20' || p.mode === 'timed') return p.asked >= 20;
  if (p.mode === 'mistakes') return queueLeft === 0;
  return false;
}

/** Accuracy in percent to one decimal (inaccurate answers do not count as correct). */
export function accuracy(p: Pick<DrillProgress, 'asked' | 'correct'>): number | null {
  return p.asked === 0 ? null : Math.round((p.correct / p.asked) * 1000) / 10;
}

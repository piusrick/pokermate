import {
  CHART_ACTIONS,
  dealHand,
  dueItems,
  gradeAnswer,
  onRight,
  onWrong,
  combosOf,
  type ChartAction,
  type Deal,
  type DrillMode,
  type GradeResult,
  type RangeChart,
  type RangePack,
  type ReviewItem,
  type Rng,
} from '@pokermate/trainer';
import coachPreflop from '../../../../data/coach/preflop.json';
import { useRangePacks } from './packs';
import { db, type DrillAttempt } from '../db/database';

/** Which spots a run asks about. */
export const SPOT_GROUPS = ['all', 'open', 'vsOpen', 'vs3bet'] as const;
export type SpotGroup = (typeof SPOT_GROUPS)[number];

export function spotGroup(chart: RangeChart): Exclude<SpotGroup, 'all'> {
  const a = chart.spot.actionBefore;
  return a === '' ? 'open' : a === '3bet' ? 'vs3bet' : 'vsOpen';
}

export function chartsFor(pack: RangePack, group: SpotGroup): RangeChart[] {
  return group === 'all' ? pack.charts : pack.charts.filter((c) => spotGroup(c) === group);
}

/** The words for a spot, e.g. "CO opens to 2.5bb, you're on the BTN, 100bb" (keys under drills.spot). */
export function spotText(chart: RangeChart): {
  key: string;
  values: Record<string, string | number>;
} {
  const { heroPos, stackBb, actionBefore } = chart.spot;
  if (actionBefore === '')
    return { key: 'drills.spot.open', values: { pos: heroPos, stack: stackBb } };
  if (actionBefore === '3bet')
    return { key: 'drills.spot.vs3bet', values: { pos: heroPos, stack: stackBb } };
  const opener = actionBefore.replace(/^open:/, '');
  const size = opener === 'SB' ? coachPreflop.sizes.smallBlindOpenBb : coachPreflop.sizes.openBb;
  return {
    key: 'drills.spot.vsOpen',
    values: { opener, size, pos: heroPos, stack: stackBb },
  };
}

/** The answers offered for a chart: fold plus every action the chart ever uses. */
export function answersFor(chart: RangeChart): ChartAction[] {
  const used = new Set<ChartAction>(['fold']);
  for (const c of chart.cells)
    for (const [a, f] of Object.entries(c.freqs)) if ((f ?? 0) > 0) used.add(a as ChartAction);
  return CHART_ACTIONS.filter((a) => used.has(a));
}

export interface Question {
  chart: RangeChart;
  deal: Deal;
  /** The queued item this question came from (Mistakes Only). */
  review?: ReviewItem;
}

export const promptRef = (chartId: string, hand: string) => `${chartId}|${hand}`;

/** A fresh question from a random chart of the group. */
export function newQuestion(charts: readonly RangeChart[], rng: Rng, borderline: number): Question {
  const chart = charts[Math.floor(rng() * charts.length)]!;
  return { chart, deal: dealHand(chart, rng, borderline) };
}

/** A question for a queued mistake, with fresh suits for the same hand class. */
export function reviewQuestion(pack: RangePack, item: ReviewItem, rng: Rng): Question | null {
  const [chartId, hand] = item.promptRef.split('|');
  const chart = pack.charts.find((c) => c.id === chartId);
  if (!chart || !hand) return null;
  const combos = combosOf(hand);
  const cards = combos[Math.floor(rng() * combos.length)]!;
  return { chart, deal: { hand, cards }, review: item };
}

/** Packs the trainer can use: the starter pack (or the owner's edited copy) and any others. */
export async function loadPacks(): Promise<RangePack[]> {
  await useRangePacks.getState().load();
  return useRangePacks.getState().packs;
}

/** Mistakes Only items for the preflop trainer that are due now. */
export async function dueMistakes(now = Date.now()): Promise<ReviewItem[]> {
  const all = await db().reviewQueue.where('drill').equals('preflop').toArray();
  return dueItems(all, now);
}

export interface AnswerInput {
  question: Question;
  answer: ChartAction | null;
  msTaken: number;
  runId: string;
  mode: DrillMode;
  packId: string;
  coachMode: string;
  hinted: boolean;
  now: Date;
  id: string;
}

/** Grade an answer, store the attempt and update the Mistakes Only queue. */
export async function saveAnswer(input: AnswerInput): Promise<GradeResult> {
  const { question, answer, now } = input;
  const result = gradeAnswer(question.chart, question.deal.hand, answer);
  const ref = promptRef(question.chart.id, question.deal.hand);
  const attempt: DrillAttempt = {
    id: input.id,
    drill: 'preflop',
    promptRef: ref,
    answer,
    correct: result.grade,
    result: result.grade === true ? 'right' : result.grade === false ? 'wrong' : 'inaccurate',
    msTaken: input.msTaken,
    at: now.toISOString(),
    runId: input.runId,
    mode: input.mode,
    packId: input.packId,
    chartId: question.chart.id,
    heroPos: question.chart.spot.heroPos,
    coachMode: input.coachMode,
    hinted: input.hinted,
  };
  const d = db();
  await d.transaction('rw', d.drillAttempts, d.reviewQueue, async () => {
    await d.drillAttempts.put(attempt);
    const queued = await d.reviewQueue.get(ref);
    const t = now.getTime();
    if (result.grade === true) {
      if (queued) {
        const next = onRight(queued, t);
        if (next) await d.reviewQueue.put(next);
        else await d.reviewQueue.delete(ref);
      }
    } else {
      await d.reviewQueue.put(onWrong(queued, { id: ref, drill: 'preflop', promptRef: ref }, t));
    }
  });
  return result;
}

export interface DrillSummary {
  attempts: number;
  correct: number;
  accuracy: number | null;
  lastPlayed: string | null;
  queued: number;
  due: number;
}

/** What the Drills hub shows for the preflop trainer. */
export const preflopSummary = (now = Date.now()) => drillSummary('preflop', now);

/** Accuracy, last played and queue of one trainer (its queue has the same name). */
export async function drillSummary(
  drill: 'preflop' | 'postflop',
  now = Date.now(),
): Promise<DrillSummary> {
  const d = db();
  const attempts = await d.drillAttempts.where('drill').equals(drill).toArray();
  const correct = attempts.filter((a) => a.correct === true).length;
  const queue = await d.reviewQueue.where('drill').equals(drill).toArray();
  const last = attempts.reduce<string | null>((m, a) => (m === null || a.at > m ? a.at : m), null);
  return {
    attempts: attempts.length,
    correct,
    accuracy: attempts.length ? Math.round((correct / attempts.length) * 1000) / 10 : null,
    lastPlayed: last,
    queued: queue.length,
    due: dueItems(queue, now).length,
  };
}

export type OddsSummary = Pick<DrillSummary, 'attempts' | 'correct' | 'accuracy' | 'lastPlayed'>;

/** What the Drills hub shows for the odds and equity drills (all five kinds together). */
export async function oddsSummary(): Promise<OddsSummary> {
  const attempts = await db()
    .drillAttempts.where('drill')
    .anyOf(['outs', 'potOdds', 'equity', 'rule24', 'combos'])
    .toArray();
  const correct = attempts.filter((a) => a.correct === true).length;
  return {
    attempts: attempts.length,
    correct,
    accuracy: attempts.length ? Math.round((correct / attempts.length) * 1000) / 10 : null,
    lastPlayed: attempts.reduce<string | null>((m, a) => (m === null || a.at > m ? a.at : m), null),
  };
}

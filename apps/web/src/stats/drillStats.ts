import type { DrillAttempt } from '../db/database';
import { localDay } from '../history/filters';

export const DRILL_KINDS = [
  'preflop',
  'postflop',
  'outs',
  'potOdds',
  'equity',
  'rule24',
  'combos',
] as const;
export type DrillKind = (typeof DRILL_KINDS)[number];

export interface AccuracyRow {
  key: string;
  answered: number;
  correct: number;
  /** Percent to one decimal, or null with no answers. */
  accuracy: number | null;
}

const row = (key: string, list: readonly DrillAttempt[]): AccuracyRow => {
  const correct = list.filter((a) => a.correct === true).length;
  return {
    key,
    answered: list.length,
    correct,
    accuracy: list.length ? Math.round((correct / list.length) * 1000) / 10 : null,
  };
};

function groupBy(list: readonly DrillAttempt[], key: (a: DrillAttempt) => string | undefined) {
  const m = new Map<string, DrillAttempt[]>();
  for (const a of list) {
    const k = key(a);
    if (k === undefined) continue;
    m.set(k, [...(m.get(k) ?? []), a]);
  }
  return m;
}

/** Spot group of a preflop chart id: starter ids are "rfi-…", "vs-…" and "vs3bet-…". */
export function spotGroupOf(chartId: string | undefined): string {
  if (!chartId) return 'other';
  if (chartId.startsWith('rfi-')) return 'open';
  if (chartId.startsWith('vs3bet-')) return 'vs3bet';
  if (chartId.startsWith('vs-')) return 'vsOpen';
  return 'other';
}

const POSITION_ORDER = ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const SPOT_ORDER = ['open', 'vsOpen', 'vs3bet', 'other'];

export interface DrillReport {
  byDrill: AccuracyRow[];
  /** Preflop trainer only. */
  byPosition: AccuracyRow[];
  bySpot: AccuracyRow[];
  /** Accuracy per local day (all drills), oldest first. */
  byDay: AccuracyRow[];
}

export function drillReport(attempts: readonly DrillAttempt[]): DrillReport {
  const byDrill = groupBy(attempts, (a) => a.drill);
  const preflop = byDrill.get('preflop') ?? [];
  const pos = groupBy(preflop, (a) => a.heroPos);
  const spot = groupBy(preflop, (a) => spotGroupOf(a.chartId));
  const days = groupBy(attempts, (a) => localDay(a.at));
  return {
    byDrill: DRILL_KINDS.filter((d) => byDrill.has(d)).map((d) => row(d, byDrill.get(d)!)),
    byPosition: POSITION_ORDER.filter((p) => pos.has(p)).map((p) => row(p, pos.get(p)!)),
    bySpot: SPOT_ORDER.filter((s) => spot.has(s)).map((s) => row(s, spot.get(s)!)),
    byDay: [...days.keys()].sort().map((d) => row(d, days.get(d)!)),
  };
}

export interface WeakSpot extends AccuracyRow {
  drill: 'preflop' | 'postflop';
  wrong: number;
}

/** A chart or topic needs this many answers, and this many wrong, before it is listed. */
const WEAK_MIN_ANSWERS = 10;
const WEAK_MIN_WRONG = 3;
/** Only the latest answers count, so a spot leaves the list once it is learnt. */
const WEAK_WINDOW = 50;

/** The preflop charts and postflop topics missed most, worst first. Attempts are oldest first. */
export function weakSpots(attempts: readonly DrillAttempt[], top = 3): WeakSpot[] {
  const lists = new Map<string, { drill: WeakSpot['drill']; key: string; list: DrillAttempt[] }>();
  const add = (drill: WeakSpot['drill'], key: string, a: DrillAttempt) => {
    const id = `${drill}|${key}`;
    const e = lists.get(id) ?? { drill, key, list: [] };
    e.list.push(a);
    lists.set(id, e);
  };
  for (const a of attempts) {
    if (a.drill === 'preflop' && a.chartId) add('preflop', a.chartId, a);
    if (a.drill === 'postflop') for (const topic of a.topics ?? []) add('postflop', topic, a);
  }
  return [...lists.values()]
    .map(({ drill, key, list }) => {
      const recent = list.slice(-WEAK_WINDOW);
      const wrong = recent.filter((a) => a.result === 'wrong').length;
      return { ...row(key, recent), drill, wrong };
    })
    .filter((r) => r.answered >= WEAK_MIN_ANSWERS && r.wrong >= WEAK_MIN_WRONG)
    .sort((a, b) => b.wrong / b.answered - a.wrong / a.answered || b.wrong - a.wrong)
    .slice(0, top);
}

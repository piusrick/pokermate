import type { Position } from '@pokermate/shared';
import { statLine, type StatLine, type StatsReport, type Totals } from './totals';

/** The stats a target can be set for (percentages in StatLine). */
export const TARGET_STATS = [
  'vpip',
  'pfr',
  'threeBet',
  'foldToThreeBet',
  'steal',
  'cbet',
  'foldToCbet',
  'checkRaise',
  'wentToShowdown',
  'wonAtShowdown',
] as const;
export type TargetStat = (typeof TARGET_STATS)[number];

const POSITIONS: readonly (Position | 'all')[] = [
  'all',
  'UTG',
  'UTG+1',
  'UTG+2',
  'MP',
  'LJ',
  'HJ',
  'CO',
  'BTN',
  'SB',
  'BB',
];

export interface Target {
  stat: TargetStat;
  position: Position | 'all';
  /** Inclusive range, in percent. */
  min: number;
  max: number;
}

export interface TargetsFile {
  schemaVersion: 1;
  note?: string;
  /** No flag for a position with fewer hands than this. */
  minHands: number;
  /** No flag for a stat with fewer chances than this. */
  minChances: number;
  targets: Target[];
}

/** Check a targets file (data/stats/targets.json); the error names the problem entry. */
export function validateTargets(
  raw: unknown,
): { ok: true; file: TargetsFile } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Not an object' };
  const f = raw as Partial<TargetsFile>;
  if (f.schemaVersion !== 1) return { ok: false, error: 'schemaVersion must be 1' };
  if (typeof f.minHands !== 'number' || !Number.isInteger(f.minHands) || f.minHands < 1)
    return { ok: false, error: 'minHands must be a whole number of at least 1' };
  if (typeof f.minChances !== 'number' || !Number.isInteger(f.minChances) || f.minChances < 1)
    return { ok: false, error: 'minChances must be a whole number of at least 1' };
  if (!Array.isArray(f.targets)) return { ok: false, error: 'targets must be a list' };
  const seen = new Set<string>();
  for (const [i, t] of f.targets.entries()) {
    const where = `Target ${i + 1}`;
    if (typeof t !== 'object' || t === null) return { ok: false, error: `${where}: not an object` };
    if (!TARGET_STATS.includes(t.stat))
      return { ok: false, error: `${where}: unknown stat "${String(t.stat)}"` };
    if (!POSITIONS.includes(t.position))
      return { ok: false, error: `${where}: unknown position "${String(t.position)}"` };
    const ok = (x: unknown) => typeof x === 'number' && x >= 0 && x <= 100;
    if (!ok(t.min) || !ok(t.max) || t.min > t.max)
      return { ok: false, error: `${where}: min and max must be 0 to 100, min no more than max` };
    const key = `${t.stat}|${t.position}`;
    if (seen.has(key))
      return { ok: false, error: `${where}: ${t.stat} at ${t.position} appears twice` };
    seen.add(key);
  }
  return { ok: true, file: f as TargetsFile };
}

export interface LeakCheck {
  target: Target;
  hands: number;
  /** How often the player could have done it. */
  chances: number;
  /** Null when there was no chance to do it yet. */
  value: number | null;
  /** low / high: outside the target; ok: inside; tooFew: under minHands or minChances (sample shown instead). */
  status: 'low' | 'high' | 'ok' | 'tooFew';
}

/** What each stat is a share of. */
const CHANCES: Record<TargetStat, keyof Totals> = {
  vpip: 'hands',
  pfr: 'hands',
  threeBet: 'threeBetChances',
  foldToThreeBet: 'foldToThreeBetChances',
  steal: 'stealChances',
  cbet: 'cbetChances',
  foldToCbet: 'foldToCbetChances',
  checkRaise: 'checkRaiseChances',
  wentToShowdown: 'sawFlop',
  wonAtShowdown: 'wentToShowdown',
};

/** Compare a stats report with the targets, position by position. */
export function findLeaks(r: StatsReport, file: TargetsFile): LeakCheck[] {
  return file.targets.map((target) => {
    const totals = target.position === 'all' ? r.all : r.byPosition[target.position];
    const line: StatLine | null = totals ? statLine(totals) : null;
    const hands = line?.hands ?? 0;
    const chances = totals ? totals[CHANCES[target.stat]] : 0;
    const value = line ? line[target.stat] : null;
    let status: LeakCheck['status'];
    if (hands < file.minHands || chances < file.minChances || value === null) status = 'tooFew';
    else if (value < target.min) status = 'low';
    else if (value > target.max) status = 'high';
    else status = 'ok';
    return { target, hands, chances, value, status };
  });
}

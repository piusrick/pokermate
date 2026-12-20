import type { Position } from '@pokermate/shared';
import { ALL_CLASSES, isHandClass, type HandClass } from './ranges';

export const CHART_ACTIONS = ['fold', 'call', 'raise', 'allIn'] as const;
export type ChartAction = (typeof CHART_ACTIONS)[number];

/** What happened before the hero acts: "" first in, "open:CO" facing an open from CO, "3bet" facing a 3-bet after opening. */
export type ActionBefore = string;

export interface SpotKey {
  tableSize: number;
  heroPos: Position;
  stackBb: number;
  actionBefore: ActionBefore;
}

export interface RangeCell {
  hand: HandClass;
  /** Frequencies that sum to 1. A hand with no cell is a pure fold. */
  freqs: Partial<Record<ChartAction, number>>;
}

export interface RangeChart {
  id: string;
  name: string;
  spot: SpotKey;
  cells: RangeCell[];
  source: 'starter' | 'owner' | 'imported';
}

export interface RangePack {
  schemaVersion: 1;
  id: string;
  name: string;
  note: string;
  source: 'starter' | 'owner' | 'imported';
  charts: RangeChart[];
}

const POSITIONS: readonly Position[] = [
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
const SOURCES = ['starter', 'owner', 'imported'] as const;

/** The frequencies for a hand in a chart (a pure fold when the chart does not list it). */
export function freqsFor(chart: RangeChart, hand: HandClass): Partial<Record<ChartAction, number>> {
  return chart.cells.find((c) => c.hand === hand)?.freqs ?? { fold: 1 };
}

/** Is a spot's action-before string one we understand? */
export function isActionBefore(a: unknown): a is ActionBefore {
  if (a === '' || a === '3bet') return true;
  return typeof a === 'string' && /^open:(UTG(\+[12])?|MP|LJ|HJ|CO|BTN|SB)$/.test(a);
}

export type PackResult = { ok: true; pack: RangePack } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Check a pack read from JSON. The error names the first problem found. */
export function validatePack(data: unknown): PackResult {
  if (!isObj(data)) return { ok: false, error: 'The file is not a range pack' };
  if (data.schemaVersion !== 1) return { ok: false, error: 'Unknown pack version' };
  for (const key of ['id', 'name', 'note'] as const)
    if (typeof data[key] !== 'string' || (key !== 'note' && !data[key]))
      return { ok: false, error: `Pack ${key} is missing` };
  if (!SOURCES.includes(data.source as never))
    return { ok: false, error: 'Pack source is not valid' };
  if (!Array.isArray(data.charts)) return { ok: false, error: 'Pack has no charts' };
  const ids = new Set<string>();
  for (const chart of data.charts as unknown[]) {
    if (!isObj(chart) || typeof chart.id !== 'string' || !chart.id)
      return { ok: false, error: 'A chart has no id' };
    const where = `chart "${chart.id}"`;
    if (ids.has(chart.id)) return { ok: false, error: `Two charts share the id in ${where}` };
    ids.add(chart.id);
    if (typeof chart.name !== 'string' || !chart.name)
      return { ok: false, error: `No name in ${where}` };
    if (!SOURCES.includes(chart.source as never))
      return { ok: false, error: `Bad source in ${where}` };
    const spot = chart.spot;
    if (
      !isObj(spot) ||
      !Number.isInteger(spot.tableSize) ||
      (spot.tableSize as number) < 2 ||
      (spot.tableSize as number) > 10 ||
      !POSITIONS.includes(spot.heroPos as Position) ||
      typeof spot.stackBb !== 'number' ||
      spot.stackBb <= 0 ||
      !isActionBefore(spot.actionBefore)
    )
      return { ok: false, error: `The spot is not valid in ${where}` };
    if (!Array.isArray(chart.cells)) return { ok: false, error: `No cells in ${where}` };
    const hands = new Set<string>();
    for (const cell of chart.cells as unknown[]) {
      if (!isObj(cell) || typeof cell.hand !== 'string' || !isHandClass(cell.hand))
        return { ok: false, error: `A hand is not valid in ${where}` };
      if (hands.has(cell.hand))
        return { ok: false, error: `${cell.hand} appears twice in ${where}` };
      hands.add(cell.hand);
      if (!isObj(cell.freqs))
        return { ok: false, error: `${cell.hand} has no frequencies in ${where}` };
      let sum = 0;
      for (const [action, f] of Object.entries(cell.freqs)) {
        if (
          !CHART_ACTIONS.includes(action as ChartAction) ||
          typeof f !== 'number' ||
          f < 0 ||
          f > 1
        )
          return { ok: false, error: `${cell.hand} has a bad frequency in ${where}` };
        sum += f;
      }
      if (Math.abs(sum - 1) > 0.001)
        return { ok: false, error: `${cell.hand} frequencies do not add up to 1 in ${where}` };
    }
  }
  return { ok: true, pack: data as unknown as RangePack };
}

/** Export a pack as the app's JSON (stable key order, one chart per block). */
export function packToJson(pack: RangePack): string {
  return JSON.stringify(pack, null, 2) + '\n';
}

/** Import a pack from JSON text, with a readable error when it is not valid. */
export function packFromJson(text: string): PackResult {
  try {
    return validatePack(JSON.parse(text));
  } catch {
    return { ok: false, error: 'The file is not valid JSON' };
  }
}

/** Cells in grid order, for tidy files. */
export function sortCells(cells: RangeCell[]): RangeCell[] {
  return [...cells].sort((a, b) => ALL_CLASSES.indexOf(a.hand) - ALL_CLASSES.indexOf(b.hand));
}

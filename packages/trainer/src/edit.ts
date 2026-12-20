import { CHART_ACTIONS, freqsFor, sortCells, type ChartAction, type RangeChart } from './pack';
import { ALL_CLASSES, comboCount, type HandClass, type Range } from './ranges';

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Tidy frequencies: drop zeros, round to 0.1%, and make them add up to exactly 1 (fold takes the rest). */
function tidy(freqs: Partial<Record<ChartAction, number>>): Partial<Record<ChartAction, number>> {
  const out: Partial<Record<ChartAction, number>> = {};
  let sum = 0;
  for (const a of CHART_ACTIONS) {
    if (a === 'fold') continue;
    const f = round(freqs[a] ?? 0);
    if (f > 0) {
      out[a] = f;
      sum += f;
    }
  }
  const fold = round(1 - sum);
  if (fold > 0) out.fold = fold;
  return out;
}

function setFreqs(chart: RangeChart, hand: HandClass, freqs: Partial<Record<ChartAction, number>>) {
  const t = tidy(freqs);
  const pureFold = Object.keys(t).length === 1 && t.fold === 1;
  const cells = chart.cells.filter((c) => c.hand !== hand);
  if (!pureFold) cells.push({ hand, freqs: t });
  return sortCells(cells);
}

/**
 * Paint one action at a frequency onto a hand. The other actions share what is left in their
 * old proportions; if there were none, the rest is fold. A frequency of 0 removes the action.
 */
export function paintCell(
  chart: RangeChart,
  hand: HandClass,
  action: ChartAction,
  freq: number,
): RangeChart {
  const f = Math.min(1, Math.max(0, freq));
  const old = freqsFor(chart, hand);
  const others = CHART_ACTIONS.filter((a) => a !== action);
  const otherSum = others.reduce((s, a) => s + (old[a] ?? 0), 0);
  const next: Partial<Record<ChartAction, number>> = { [action]: f };
  for (const a of others)
    next[a] = otherSum > 0 ? ((old[a] ?? 0) / otherSum) * (1 - f) : a === 'fold' ? 1 - f : 0;
  return { ...chart, source: 'owner', cells: setFreqs(chart, hand, next) };
}

/** The hands that take one action, weighted by how often (for the text format). */
export function actionRange(chart: RangeChart, action: ChartAction): Range {
  const r: Range = new Map();
  for (const c of chart.cells) {
    const f = c.freqs[action] ?? 0;
    if (f > 0) r.set(c.hand, round(f));
  }
  return r;
}

/** Replace one action's range: listed hands get their weight, every other hand loses the action. */
export function applyActionRange(chart: RangeChart, action: ChartAction, range: Range): RangeChart {
  let next: RangeChart = { ...chart, source: 'owner' };
  for (const hand of ALL_CLASSES) {
    const want = range.get(hand) ?? 0;
    if ((freqsFor(next, hand)[action] ?? 0) !== want) next = paintCell(next, hand, action, want);
  }
  return next;
}

/** Combos that are played (not folded), weighted by frequency, and their share of 1,326. */
export function playedCombos(chart: RangeChart): { combos: number; percent: number } {
  let combos = 0;
  for (const c of chart.cells) combos += comboCount(c.hand) * (1 - (c.freqs.fold ?? 0));
  combos = Math.round(combos * 10) / 10;
  return { combos, percent: Math.round((combos / 1326) * 1000) / 10 };
}

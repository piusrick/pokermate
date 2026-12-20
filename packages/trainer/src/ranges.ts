import type { Card, Rank } from '@pokermate/shared';

/** Ranks from high to low, as the grid shows them. */
export const GRID_RANKS: readonly Rank[] = [
  'A',
  'K',
  'Q',
  'J',
  'T',
  '9',
  '8',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
];
const SUITS = ['s', 'h', 'd', 'c'] as const;
const idx = (r: string) => GRID_RANKS.indexOf(r as Rank);

/** A starting-hand class: "AA", "AKs" or "AKo". */
export type HandClass = string;
/** A weighted range: hand class to weight (0 < weight <= 1). Missing classes are not in the range. */
export type Range = Map<HandClass, number>;

/** The 13 x 13 grid: pairs on the diagonal, suited above it, offsuit below. */
export function gridClasses(): HandClass[][] {
  return GRID_RANKS.map((row, i) =>
    GRID_RANKS.map((col, j) => (i === j ? row + col : i < j ? `${row}${col}s` : `${col}${row}o`)),
  );
}

/** Every hand class in grid order. */
export const ALL_CLASSES: readonly HandClass[] = gridClasses().flat();

export function isHandClass(c: string): boolean {
  return ALL_CLASSES.includes(c);
}

/** The class of two hole cards: [Ah, Kh] -> "AKs". */
export function classOf(a: Card, b: Card): HandClass {
  const [hi, lo] = idx(a[0]!) <= idx(b[0]!) ? [a, b] : [b, a];
  if (hi[0] === lo[0]) return hi[0]! + lo[0]!;
  return `${hi[0]}${lo[0]}${hi[1] === lo[1] ? 's' : 'o'}`;
}

/** The actual card pairs in a hand class. */
export function combosOf(c: HandClass): [Card, Card][] {
  const a = c[0] as Rank;
  const b = c[1] as Rank;
  const out: [Card, Card][] = [];
  if (a === b) {
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++) out.push([`${a}${SUITS[i]!}`, `${b}${SUITS[j]!}`]);
    return out;
  }
  for (const s1 of SUITS)
    for (const s2 of SUITS) {
      if ((c[2] === 's') !== (s1 === s2)) continue;
      out.push([`${a}${s1}`, `${b}${s2}`]);
    }
  return out;
}

/** Combinations of a class still possible when some cards are known (card removal). */
export function combosLeft(c: HandClass, dead: readonly Card[]): number {
  const gone = new Set(dead);
  return combosOf(c).filter(([x, y]) => !gone.has(x) && !gone.has(y)).length;
}

export const comboCount = (c: HandClass) => (c.length === 2 ? 6 : c[2] === 's' ? 4 : 12);

/** Weighted number of combinations in a range. */
export function rangeCombos(r: Range): number {
  let n = 0;
  for (const [c, w] of r) n += comboCount(c) * w;
  return n;
}

/** Share of all 1,326 starting hands, in percent. */
export function rangePercent(r: Range): number {
  return (rangeCombos(r) / 1326) * 100;
}

export type ParseResult = { ok: true; range: Range } | { ok: false; error: string };

/** Classes named by one item: "AKs", "AK", "22+", "A2s+", "TT-88", "T9s-65s", "A9s-A6s". */
function expand(item: string): HandClass[] | null {
  const plus = item.endsWith('+');
  const body = plus ? item.slice(0, -1) : item;
  const dash = body.split('-');
  if (dash.length === 2) {
    const [from, to] = dash as [string, string];
    if (!isHandClass(from) || !isHandClass(to) || plus) return null;
    const kind = (c: string) => (c.length === 2 ? 'p' : c[2]);
    if (kind(from) !== kind(to)) return null;
    if (from.length === 2) {
      const [a, b] = [idx(from[0]!), idx(to[0]!)].sort((x, y) => x - y) as [number, number];
      return GRID_RANKS.slice(a, b + 1).map((r) => r + r);
    }
    const gap = (c: string) => idx(c[1]!) - idx(c[0]!);
    // Same high card, kicker runs (A9s-A6s); or same gap, connectors (T9s-65s).
    if (from[0] === to[0]) {
      const [a, b] = [idx(from[1]!), idx(to[1]!)].sort((x, y) => x - y) as [number, number];
      return GRID_RANKS.slice(a, b + 1).map((k) => `${from[0]}${k}${from[2]}`);
    }
    if (gap(from) !== gap(to)) return null;
    const [a, b] = [idx(from[0]!), idx(to[0]!)].sort((x, y) => x - y) as [number, number];
    const g = gap(from);
    return GRID_RANKS.slice(a, b + 1).map((h) => `${h}${GRID_RANKS[idx(h) + g]}${from[2]}`);
  }
  if (body.length === 2 && body[0] !== body[1] && !plus) {
    if (!isHandClass(`${body}s`) && !isHandClass(`${body[1]}${body[0]}s`)) return null;
    const c = isHandClass(`${body}s`) ? body : body[1]! + body[0]!;
    return [`${c}s`, `${c}o`];
  }
  if (!isHandClass(body)) return null;
  if (!plus) return [body];
  if (body.length === 2) return GRID_RANKS.slice(0, idx(body[0]!) + 1).map((r) => r + r);
  // A2s+ -> A2s up to AKs: kickers from this one up to just below the high card.
  return GRID_RANKS.slice(idx(body[0]!) + 1, idx(body[1]!) + 1).map(
    (k) => `${body[0]}${k}${body[2]}`,
  );
}

/**
 * Parse the plain-text range format: comma-separated items, each optionally ":weight"
 * (0 to 1). Later items override earlier ones. An empty string is the empty range.
 */
export function parseRange(text: string): ParseResult {
  const range: Range = new Map();
  for (const raw of text.split(',')) {
    const item = raw.trim();
    if (!item) continue;
    const [hands, weightText, extra] = item.split(':');
    let weight = 1;
    if (extra !== undefined) return { ok: false, error: `Cannot read "${item}"` };
    if (weightText !== undefined) {
      weight = Number(weightText);
      if (!Number.isFinite(weight) || weight <= 0 || weight > 1)
        return { ok: false, error: `Weight must be above 0 and at most 1 in "${item}"` };
    }
    const classes = expand(hands!.trim());
    if (!classes) return { ok: false, error: `Cannot read "${item}"` };
    for (const c of classes) range.set(c, weight);
  }
  return { ok: true, range };
}

/** Write a range in the text format, joining runs ("22+", "A2s+", "TT-55", "A9s-A6s"). */
export function writeRange(r: Range): string {
  const parts: string[] = [];
  const emitRun = (run: HandClass[], w: number, top: boolean) => {
    const wt = w === 1 ? '' : `:${w}`;
    if (run.length === 1) parts.push(run[0]! + wt);
    else if (top) parts.push(`${run[run.length - 1]}+${wt}`);
    else parts.push(`${run[0]}-${run[run.length - 1]}${wt}`);
  };
  // A run that starts at the top of its row (AA, or the kicker just below the high card) is written with "+".
  const runOf = (classes: HandClass[]) => {
    let run: HandClass[] = [];
    let w = 0;
    let top = false;
    classes.forEach((c, i) => {
      const cw = r.get(c);
      if (cw !== undefined && run.length > 0 && cw === w) {
        run.push(c);
        return;
      }
      if (run.length) emitRun(run, w, top);
      run = cw === undefined ? [] : [c];
      w = cw ?? 0;
      top = i === 0;
    });
    if (run.length) emitRun(run, w, top);
  };
  runOf(GRID_RANKS.map((x) => x + x));
  for (const kind of ['s', 'o'] as const)
    for (let h = 0; h < 12; h++) {
      const kicks = GRID_RANKS.slice(h + 1).map((k) => `${GRID_RANKS[h]}${k}${kind}`);
      runOf(kicks);
    }
  return parts.join(', ');
}

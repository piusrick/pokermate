import type { PlayKind, Position, ReviewedDecision } from '@pokermate/shared';

const STREETS = ['preflop', 'flop', 'turn', 'river'] as const;
const FACING = ['none', 'open', 'reraise', 'bet'] as const;
const KINDS = ['fold', 'check', 'call', 'raise'] as const;

/** One kind of leak from data/stats/leak-types.json. */
export interface LeakType {
  id: string;
  when: {
    streets: ReviewedDecision['street'][];
    facing: ReviewedDecision['facing'][];
    coach: PlayKind[];
    /** Only when the coach used one of these rules. */
    rules?: string[];
  };
  mistakes: PlayKind[];
  /** Show the big blinds lost. */
  cost: boolean;
  /** In-app address of the drill that practises it. */
  drill: string;
}

export interface LeakTypesFile {
  schemaVersion: 1;
  note?: string;
  minChances: number;
  minMistakes: number;
  /** Mistakes as a share of the chances, 0 to 1. */
  minRate: number;
  trendHands: number;
  top: number;
  worstHands: number;
  types: LeakType[];
}

/** Check a leak types file (data/stats/leak-types.json); the error names the problem entry. */
export function validateLeakTypes(
  raw: unknown,
): { ok: true; file: LeakTypesFile } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Not an object' };
  const f = raw as Partial<LeakTypesFile>;
  if (f.schemaVersion !== 1) return { ok: false, error: 'schemaVersion must be 1' };
  for (const key of ['minChances', 'minMistakes', 'trendHands', 'top', 'worstHands'] as const)
    if (!Number.isInteger(f[key]) || f[key]! < 1)
      return { ok: false, error: `${key} must be a whole number of at least 1` };
  if (typeof f.minRate !== 'number' || f.minRate < 0 || f.minRate > 1)
    return { ok: false, error: 'minRate must be 0 to 1' };
  if (!Array.isArray(f.types)) return { ok: false, error: 'types must be a list' };
  const seen = new Set<string>();
  const within = (list: unknown, known: readonly string[]) =>
    Array.isArray(list) && list.length > 0 && list.every((x) => known.includes(x as string));
  for (const [i, t] of f.types.entries()) {
    const where = `Type ${i + 1}${typeof t?.id === 'string' ? ` (${t.id})` : ''}`;
    if (typeof t?.id !== 'string' || !t.id) return { ok: false, error: `${where}: id is missing` };
    if (seen.has(t.id)) return { ok: false, error: `${where}: the id is used twice` };
    seen.add(t.id);
    if (
      !within(t.when?.streets, STREETS) ||
      !within(t.when?.facing, FACING) ||
      !within(t.when?.coach, KINDS)
    )
      return { ok: false, error: `${where}: when needs known streets, facing and coach actions` };
    if (!within(t.mistakes, KINDS))
      return { ok: false, error: `${where}: mistakes must list known actions` };
    if (typeof t.drill !== 'string' || !t.drill.startsWith('/drills/'))
      return { ok: false, error: `${where}: drill must start with /drills/` };
  }
  return { ok: true, file: f as LeakTypesFile };
}

/** The one leak type a decision belongs to, or null when it is not judged. */
export function leakTypeOf(d: ReviewedDecision, file: LeakTypesFile): LeakType | null {
  return (
    file.types.find(
      ({ when: w }) =>
        w.streets.includes(d.street) &&
        w.facing.includes(d.facing) &&
        w.coach.includes(d.coach) &&
        (!w.rules || w.rules.includes(d.rule)),
    ) ?? null
  );
}

export interface ReviewedHand {
  id: string;
  decisions: readonly ReviewedDecision[];
}

export interface Rate {
  chances: number;
  mistakes: number;
}

export interface MyLeak extends Rate {
  type: LeakType;
  /** Big blinds lost; null for types without a cost. */
  costBb: number | null;
  /** Mistakes by street and by position, most first. */
  streets: [ReviewedDecision['street'], number][];
  positions: [Position, number][];
  /** The hands to look at first: the dearest, then the newest. One entry per hand. */
  worst: { handId: string; index: number; costBb: number | null }[];
  /** The last `trendHands` hands against the same number before; null without enough chances. */
  trend: { recent: Rate; before: Rate } | null;
}

export interface MyLeaksReport {
  hands: number;
  /** Decisions judged, and how many were mistakes. */
  decisions: number;
  mistakes: number;
  /** Repeated mistakes, worst first. */
  leaks: MyLeak[];
  /** Mistakes seen in situations that have not come up often enough yet. */
  waiting: { type: LeakType; mistakes: number; needed: number }[];
}

function ranked<K>(list: readonly K[]): [K, number][] {
  const m = new Map<K, number>();
  for (const k of list) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

/** Find the player's repeated mistakes. `hands` are oldest first, without practice or room hands. */
export function myLeaks(hands: readonly ReviewedHand[], file: LeakTypesFile): MyLeaksReport {
  interface Seen {
    d: ReviewedDecision;
    handId: string;
    hand: number;
    mistake: boolean;
  }
  const byType = new Map<LeakType, Seen[]>();
  for (const [hand, h] of hands.entries())
    for (const d of h.decisions) {
      const type = leakTypeOf(d, file);
      if (!type) continue;
      const mistake = type.mistakes.includes(d.played) && !d.accepted.includes(d.played);
      const list = byType.get(type) ?? [];
      list.push({ d, handId: h.id, hand, mistake });
      byType.set(type, list);
    }

  const out: MyLeaksReport = {
    hands: hands.length,
    decisions: 0,
    mistakes: 0,
    leaks: [],
    waiting: [],
  };
  const rate = (list: readonly Seen[]): Rate => ({
    chances: list.length,
    mistakes: list.filter((s) => s.mistake).length,
  });
  for (const type of file.types) {
    const list = byType.get(type) ?? [];
    const all = rate(list);
    out.decisions += all.chances;
    out.mistakes += all.mistakes;
    if (all.chances < file.minChances) {
      if (all.mistakes)
        out.waiting.push({
          type,
          mistakes: all.mistakes,
          needed: file.minChances - all.chances,
        });
      continue;
    }
    if (all.mistakes < file.minMistakes || all.mistakes < all.chances * file.minRate) continue;
    const wrong = list.filter((s) => s.mistake);
    const cost = (s: Seen) => (type.cost ? s.d.costBb : null);
    const handsSeen = new Set<string>();
    const start = hands.length - file.trendHands;
    const recent = rate(list.filter((s) => s.hand >= start));
    const before = rate(list.filter((s) => s.hand < start && s.hand >= start - file.trendHands));
    out.leaks.push({
      type,
      ...all,
      costBb: type.cost ? wrong.reduce((sum, s) => sum + (s.d.costBb ?? 0), 0) : null,
      streets: ranked(wrong.map((s) => s.d.street)),
      positions: ranked(wrong.map((s) => s.d.position)),
      worst: [...wrong]
        .sort((a, b) => (cost(b) ?? 0) - (cost(a) ?? 0) || b.hand - a.hand)
        .filter((s) => !handsSeen.has(s.handId) && handsSeen.add(s.handId))
        .slice(0, file.worstHands)
        .map((s) => ({ handId: s.handId, index: s.d.index, costBb: cost(s) })),
      trend:
        recent.chances >= file.minChances && before.chances >= file.minChances
          ? { recent, before }
          : null,
    });
  }
  out.leaks.sort((a, b) => (b.costBb ?? 0) - (a.costBb ?? 0) || b.mistakes - a.mistakes);
  out.waiting.sort((a, b) => a.needed - b.needed || b.mistakes - a.mistakes);
  return out;
}

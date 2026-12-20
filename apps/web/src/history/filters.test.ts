import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredHand } from '../game/summary';
import { SCHEMA_VERSION } from '../db/database';
import { freshGame, playHands } from '../test-utils';
import {
  exportJson,
  exportText,
  filterHands,
  formatResult,
  heroNet,
  NO_FILTERS,
  potOf,
} from './filters';

let hands: StoredHand[];

/** Copies of real stored hands with the fields under test set by hand. */
function variants(): StoredHand[] {
  const [a, b, c, d] = hands as [StoredHand, StoredHand, StoredHand, StoredHand];
  const win = (h: StoredHand, net: number) => ({
    ...h.netResult,
    [h.heroSeat]: net,
  });
  return [
    {
      ...a,
      id: 'a',
      startedAt: new Date(2026, 11, 1, 10).toISOString(),
      heroPosition: 'BTN',
      netResult: win(a, 900),
      tags: ['bluff'],
      notes: '',
      flagged: true,
      flaggedKey: 1,
      isReplay: false,
    },
    {
      ...b,
      id: 'b',
      startedAt: new Date(2026, 11, 5, 10).toISOString(),
      heroPosition: 'BB',
      netResult: win(b, -300),
      tags: [],
      notes: 'Should have folded the river',
      flagged: false,
      flaggedKey: 0,
      isReplay: false,
    },
    {
      ...c,
      id: 'c',
      startedAt: new Date(2026, 11, 9, 10).toISOString(),
      heroPosition: 'BTN',
      netResult: win(c, -1200),
      tags: ['cooler'],
      notes: '',
      flagged: false,
      flaggedKey: 0,
      isReplay: false,
    },
    {
      ...d,
      id: 'd',
      startedAt: new Date(2026, 11, 9, 22).toISOString(),
      heroPosition: 'SB',
      netResult: win(d, 0),
      tags: ['practice'],
      notes: 'BLUFF spot',
      flagged: false,
      flaggedKey: 0,
      isReplay: true,
    },
  ];
}
const ids = (list: StoredHand[]) => list.map((h) => h.id);

describe('history filters and export', () => {
  beforeEach(async () => {
    freshGame();
    hands = await playHands(4);
  });

  it('filters: date range, position, result, tag, pot size, flagged', () => {
    const v = variants();
    expect(ids(filterHands(v, NO_FILTERS))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(filterHands(v, { ...NO_FILTERS, from: '2026-12-05', to: '2026-12-09' }))).toEqual([
      'b',
      'c',
      'd',
    ]);
    expect(ids(filterHands(v, { ...NO_FILTERS, to: '2026-12-01' }))).toEqual(['a']);
    expect(ids(filterHands(v, { ...NO_FILTERS, position: 'BTN' }))).toEqual(['a', 'c']);
    expect(ids(filterHands(v, { ...NO_FILTERS, result: 'won' }))).toEqual(['a']);
    expect(ids(filterHands(v, { ...NO_FILTERS, result: 'lost' }))).toEqual(['b', 'c']);
    expect(ids(filterHands(v, { ...NO_FILTERS, tag: 'cooler' }))).toEqual(['c']);
    expect(ids(filterHands(v, { ...NO_FILTERS, flaggedOnly: true }))).toEqual(['a']);
    expect(ids(filterHands(v, { ...NO_FILTERS, includePractice: false }))).toEqual(['a', 'b', 'c']);
    // Pot size, in big blinds, against each hand's real pot.
    const biggest = Math.max(...v.map(potOf));
    const minPotBb = biggest / v[0]!.bigBlind;
    expect(filterHands(v, { ...NO_FILTERS, minPotBb }).every((h) => potOf(h) >= biggest)).toBe(
      true,
    );
    expect(filterHands(v, { ...NO_FILTERS, minPotBb: minPotBb + 1 })).toEqual([]);
    // Filters combine.
    expect(ids(filterHands(v, { ...NO_FILTERS, position: 'BTN', result: 'lost' }))).toEqual(['c']);
  });

  it('search finds hands by tag and note text', () => {
    const v = variants();
    expect(ids(filterHands(v, { ...NO_FILTERS, search: 'bluff' }))).toEqual(['a', 'd']);
    expect(ids(filterHands(v, { ...NO_FILTERS, search: '  RIVER ' }))).toEqual(['b']);
    expect(ids(filterHands(v, { ...NO_FILTERS, search: 'cool' }))).toEqual(['c']);
    expect(filterHands(v, { ...NO_FILTERS, search: 'nothing like this' })).toEqual([]);
  });

  it('export JSON contains the selected hands, unchanged', () => {
    const chosen = [hands[2]!, hands[0]!];
    const parsed = JSON.parse(exportJson(chosen)) as {
      app: string;
      schemaVersion: number;
      hands: StoredHand[];
    };
    expect(parsed.app).toBe('PokerMate');
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.hands).toEqual(chosen);
    // The text export has one PokerStars-style block per hand, with the player named Hero.
    const text = exportText(chosen);
    expect(text.match(/^PokerMate Hand #/gm)).toHaveLength(2);
    expect(text).toContain('Hero');
  });

  it('results show chips with big blinds alongside', () => {
    expect(formatResult(12300, 300, 'en')).toBe('+12,300 (+41bb)');
    expect(formatResult(-450, 300, 'en')).toBe('-450 (-1.5bb)');
    expect(formatResult(0, 300, 'en')).toBe('0 (0bb)');
    expect(heroNet(hands[0]!)).toBe(hands[0]!.netResult[hands[0]!.heroSeat]);
  });
});

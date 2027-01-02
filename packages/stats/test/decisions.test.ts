import { describe, expect, it } from 'vitest';
import type { PlayKind, ReviewedDecision } from '@pokermate/shared';
import typesJson from '../../../data/stats/leak-types.json';
import { leakTypeOf, myLeaks, validateLeakTypes, type LeakTypesFile } from '../src/index';

const file = typesJson as unknown as LeakTypesFile;

const decision = (patch: Partial<ReviewedDecision> = {}): ReviewedDecision => ({
  index: 9,
  street: 'river',
  position: 'BB',
  facing: 'bet',
  coach: 'fold',
  rule: 'foldNoOdds',
  accepted: ['fold'],
  played: 'fold',
  costBb: null,
  ...patch,
});
const badCall = (costBb = 2, patch: Partial<ReviewedDecision> = {}) =>
  decision({ played: 'call', costBb, ...patch });
/** One hand per decision, oldest first. */
const hands = (list: ReviewedDecision[]) => list.map((d, i) => ({ id: `h${i}`, decisions: [d] }));
const times = (n: number, make: () => ReviewedDecision) => Array.from({ length: n }, make);

describe('leak types file', () => {
  it('validates; a bad file is refused with the reason', () => {
    expect(validateLeakTypes(typesJson).ok).toBe(true);
    const bad = (patch: object) => validateLeakTypes({ ...typesJson, ...patch });
    const [first] = typesJson.types;
    expect(bad({ schemaVersion: 2 })).toEqual({ ok: false, error: 'schemaVersion must be 1' });
    expect(bad({ minChances: 0 })).toMatchObject({ ok: false });
    expect(bad({ minRate: 2 })).toEqual({ ok: false, error: 'minRate must be 0 to 1' });
    expect(bad({ types: [first, first] })).toEqual({
      ok: false,
      error: 'Type 2 (looseOpen): the id is used twice',
    });
    expect(bad({ types: [{ ...first, mistakes: ['shove'] }] })).toMatchObject({ ok: false });
    expect(bad({ types: [{ ...first, when: { streets: ['flop'] } }] })).toMatchObject({
      ok: false,
    });
    expect(bad({ types: [{ ...first, drill: 'https://example.com' }] })).toMatchObject({
      ok: false,
    });
  });
});

describe('my leaks', () => {
  it('each decision goes into exactly one leak type', () => {
    const fits = (d: ReviewedDecision) =>
      file.types.filter(
        ({ when: w }) =>
          w.streets.includes(d.street) && w.facing.includes(d.facing) && w.coach.includes(d.coach),
      );
    for (const street of ['preflop', 'flop', 'turn', 'river'] as const)
      for (const facing of street === 'preflop'
        ? (['none', 'open', 'reraise'] as const)
        : (['none', 'bet'] as const))
        for (const coach of ['fold', 'check', 'call', 'raise'] as PlayKind[]) {
          const d = decision({ street, facing, coach, rule: 'other' });
          const possible =
            facing === 'none'
              ? coach === 'raise' || (street === 'preflop' ? coach === 'fold' : coach === 'check')
              : coach !== 'check';
          // A free check or a limp the coach agrees with is the only thing left unjudged.
          expect(leakTypeOf(d, file) !== null, `${street} ${facing} ${coach}`).toBe(possible);
          // Only bets with nothing to face have several types; the coach's rule picks one.
          if (fits(d).length > 1) expect([facing, coach]).toEqual(['none', 'raise']);
        }
    const bet = { street: 'flop', facing: 'none', coach: 'raise' } as const;
    expect(leakTypeOf(decision({ ...bet, rule: 'valueBet' }), file)!.id).toBe('missedValue');
    expect(leakTypeOf(decision({ ...bet, rule: 'cbet' }), file)!.id).toBe('missedCbet');
    expect(leakTypeOf(decision({ ...bet, rule: 'bluff' }), file)!.id).toBe('missedBluff');
  });

  it('bet and check leaks show no big blind cost', () => {
    const missed = times(12, () =>
      decision({
        street: 'turn',
        facing: 'none',
        coach: 'raise',
        rule: 'valueBet',
        accepted: ['raise'],
        played: 'check',
      }),
    );
    const [leak] = myLeaks(hands(missed), file).leaks;
    expect(leak).toMatchObject({ mistakes: 12, chances: 12, costBb: null });
    expect(leak!.worst[0]!.costBb).toBeNull();
  });

  it('close spots are not counted as mistakes', () => {
    const close = times(12, () => badCall(0, { accepted: ['fold', 'call'] }));
    expect(myLeaks(hands(close), file)).toMatchObject({ decisions: 12, mistakes: 0, leaks: [] });
  });

  it('no leak is shown under 10 chances; the number still needed is shown', () => {
    const nine = times(9, () => badCall());
    const r = myLeaks(hands(nine), file);
    expect(r.leaks).toEqual([]);
    expect(r.waiting).toMatchObject([{ type: { id: 'looseCallRiver' }, mistakes: 9, needed: 1 }]);
    const ten = myLeaks(hands([...nine, decision()]), file);
    expect(ten.leaks[0]).toMatchObject({ mistakes: 9, chances: 10, costBb: 18 });
    expect(ten.waiting).toEqual([]);
  });

  it('a rare slip is not a leak', () => {
    // 3 of 40 is under the 10% share; 2 of 12 is under three mistakes.
    const mix = (wrong: number, right: number) =>
      myLeaks(hands([...times(wrong, () => badCall()), ...times(right, () => decision())]), file);
    expect(mix(3, 37).leaks).toEqual([]);
    expect(mix(2, 10).leaks).toEqual([]);
    expect(mix(4, 36).leaks).toHaveLength(1);
  });

  it('leaks are ordered by cost, then by how often they happen', () => {
    const noCost = (coach: PlayKind, played: PlayKind) =>
      decision({ street: 'preflop', facing: 'none', coach, accepted: [coach], played });
    const r = myLeaks(
      hands([
        ...times(12, () => noCost('fold', 'call')),
        ...times(15, () => noCost('raise', 'fold')),
        ...times(10, () => badCall(1)),
        ...times(10, () => badCall(3, { street: 'flop' })),
      ]),
      file,
    );
    expect(r.leaks.map((l) => l.type.id)).toEqual([
      'looseCallEarly',
      'looseCallRiver',
      'missedOpen',
      'looseOpen',
    ]);
  });

  it('shows streets, positions and the five dearest hands, one entry per hand', () => {
    const list = Array.from({ length: 12 }, (_, i) =>
      badCall(i, { street: i < 4 ? 'flop' : 'turn', position: i < 2 ? 'SB' : 'BB' }),
    );
    const all = hands(list);
    all[11]!.decisions.push(badCall(50, { street: 'turn', index: 12 }));
    const [leak] = myLeaks(all, file).leaks;
    expect(leak!.streets).toEqual([
      ['turn', 9],
      ['flop', 4],
    ]);
    expect(leak!.positions).toEqual([
      ['BB', 11],
      ['SB', 2],
    ]);
    expect(leak!.worst.map((w) => w.handId)).toEqual(['h11', 'h10', 'h9', 'h8', 'h7']);
    expect(leak!.worst[0]).toEqual({ handId: 'h11', index: 12, costBb: 50 });
  });

  it('the trend compares the last 200 hands with the 200 before', () => {
    // 100 old hands that count for neither, then 200 with 50% wrong, then 200 with 20% wrong.
    const part = (n: number, every: number) =>
      Array.from({ length: n }, (_, i) => (i % 10 < every ? badCall() : decision()));
    const r = myLeaks(hands([...part(100, 10), ...part(200, 5), ...part(200, 2)]), file);
    expect(r.leaks[0]!.trend).toEqual({
      before: { chances: 200, mistakes: 100 },
      recent: { chances: 200, mistakes: 40 },
    });
    expect(myLeaks(hands(part(205, 5)), file).leaks[0]!.trend).toBeNull();
  });
});

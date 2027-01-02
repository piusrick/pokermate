import { describe, expect, it } from 'vitest';
import type { Action } from '@pokermate/shared';
import { legalActions } from '@pokermate/engine';
import spotsJson from '../../../data/postflop/spots.json';
import {
  dealSpot,
  gradePostflop,
  judgeSpot,
  POSTFLOP_DRILL,
  POSTFLOP_STREETS,
  POSTFLOP_TOPICS,
  spotHand,
  validateSpots,
  type PostflopSpot,
  type SetSpotEntry,
} from '../src';
import { pack } from './helpers';

const seed = (n: number) => (n * 7919).toString(16).padStart(32, '0');
const deal = (n: number, topic: Parameters<typeof dealSpot>[0]['topic'] = 'all', street = 'all') =>
  dealSpot({ seed: seed(n), topic, street: street as 'all' }, pack)!;
/** The first n spots of a fixed series, dealt once for the whole file. */
const dealt: PostflopSpot[] = [];
const many = (n: number) => {
  while (dealt.length < n) dealt.push(deal(dealt.length + 1));
  return dealt.slice(0, n);
};

const entries = spotsJson.spots as unknown as SetSpotEntry[];
const only = (patch: Record<string, unknown>) =>
  validateSpots({ schemaVersion: 1, spots: [{ ...entries[0], ...patch }] });

describe('dealing postflop spots', () => {
  it('a dealt spot always stops at a legal postflop decision for the player', () => {
    for (const s of many(60)) {
      const hand = spotHand(s)!;
      expect(hand).not.toBeNull();
      expect(hand.board).toEqual(s.board);
      expect(legalActions(hand)!.seat).toBe(0);
    }
  });

  it('the same seed gives the same spot', () => {
    expect(deal(5)).toEqual(deal(5));
    expect(deal(5)).not.toEqual(deal(6));
  });

  it("a spot never contains or shows opponents' cards", () => {
    for (const s of many(20)) {
      const known = new Set([...s.heroCards, ...s.board]);
      const inSpot = JSON.stringify(s).match(/"[2-9TJQKA][shdc]"/g) ?? [];
      expect(inSpot).toHaveLength(known.size);
      expect(JSON.stringify(s)).not.toMatch(/seed"|deck|hole/);
    }
  });

  it('topic and street filters only return matching spots', () => {
    for (const topic of POSTFLOP_TOPICS)
      for (let i = 1; i <= 5; i++) {
        // The grading estimate uses more samples than the deal, so a spot on the edge of a
        // topic may move; the situation (bet to face, draw, raiser on the flop) never does.
        const j = judgeSpot(deal(i, topic), pack)!;
        const f = j.advice.why.facts!;
        if (topic === 'value') expect(f.equity).toBeGreaterThan(1 / (f.opponents + 1) - 0.05);
        else if (topic === 'bluffs')
          expect(f.equity).toBeLessThan(POSTFLOP_DRILL.bluffMaxEquity + 0.05);
        else expect(j.topics).toContain(topic);
        expect(f.toCall > 0).toBe(topic === 'facingBet' || (topic === 'draws' && f.toCall > 0));
      }
    for (const street of POSTFLOP_STREETS)
      for (let i = 1; i <= 5; i++)
        expect(judgeSpot(deal(i, 'all', street), pack)!.street).toBe(street);
  });
});

describe('grading', () => {
  const check: Action = { type: 'check' };
  const bet = (amount: number): Action => ({ type: 'bet', amount });

  it("the coach's action is right; a different action in a clear spot is wrong", () => {
    for (const s of many(40)) {
      const j = judgeSpot(s, pack)!;
      const level = spotHand(s)!.currentBet;
      expect(gradePostflop(j.advice.play, j.accepted, level)).toBe(true);
      if (new Set(j.accepted.map((a) => a.type)).size > 1) continue;
      const other: Action = j.advice.play.type === 'fold' ? bet(900) : { type: 'fold' };
      expect(gradePostflop(other, j.accepted, level)).toBe(false);
    }
    expect(gradePostflop(null, [check], 0)).toBe(false);
  });

  it('in a close spot, both actions are right', () => {
    const close = many(100)
      .map((s) => judgeSpot(s, pack)!)
      .filter((j) => new Set(j.accepted.map((a) => a.type)).size > 1);
    expect(close.length).toBeGreaterThan(5);
    for (const j of close)
      for (const a of j.accepted)
        expect(gradePostflop(a, j.accepted, spotHand(j.spot)!.currentBet)).toBe(true);
  }, 30_000);

  it('right action with a size more than 25% away is inaccurate', () => {
    expect(gradePostflop(bet(1000), [bet(1000)], 0)).toBe(true);
    expect(gradePostflop(bet(1250), [bet(1000)], 0)).toBe(true);
    expect(gradePostflop(bet(750), [bet(1000)], 0)).toBe(true);
    expect(gradePostflop(bet(1300), [bet(1000)], 0)).toBe('inaccurate');
    expect(gradePostflop({ type: 'allIn', to: 20_000 }, [bet(1000)], 0)).toBe('inaccurate');
    expect(gradePostflop(check, [bet(1000)], 0)).toBe(false);
    // An all-in for less than the bet is a call, not a raise.
    const call: Action = { type: 'call', amount: 2000 };
    expect(gradePostflop({ type: 'allIn', to: 2000 }, [call], 3000)).toBe(true);
  });

  it("grading does not change when the coach's random draws change (200 spots)", () => {
    for (const s of many(200)) {
      const j = judgeSpot(s, pack)!;
      const level = spotHand(s)!.currentBet;
      for (const n of [1, 2, 3]) {
        const again = judgeSpot(s, pack, { seed: seed(n) })!;
        expect(gradePostflop(again.advice.play, j.accepted, level), s.id).toBe(true);
      }
    }
  }, 120_000);
});

describe('set spots (data/postflop/spots.json)', () => {
  const file = validateSpots(spotsJson);

  it('the starter file has 20 valid spots, explained in all three languages', () => {
    expect(file).toMatchObject({ ok: true });
    if (!file.ok) return;
    expect(file.spots).toHaveLength(20);
    for (const s of file.spots)
      expect(Object.keys(s.why).sort()).toEqual(['en', 'zh-Hans', 'zh-Hant']);
  });

  it("the starter answers agree with the coach's rules", () => {
    if (!file.ok) throw new Error(file.error);
    for (const { spot, answer } of file.spots) {
      const coach = judgeSpot(spot, pack)!;
      const level = spotHand(spot)!.currentBet;
      expect(gradePostflop(coach.advice.play, answer!, level), spot.id).toBe(true);
    }
  });

  it('an owner answer in spots.json overrides the coach', () => {
    const grade = (answer?: string[]) => {
      const v = only({ answer });
      if (!v.ok) throw new Error(v.error);
      const { spot, answer: plays } = v.spots[0]!;
      const j = judgeSpot(spot as PostflopSpot, pack, plays ? { answer: plays } : {})!;
      return [j.ownerAnswer, gradePostflop({ type: 'check' }, j.accepted, 0)];
    };
    expect(grade(['check'])).toEqual([true, true]);
    expect(grade(undefined)).toEqual([false, false]);
  });

  it('a bad spots file is refused with the reason', () => {
    const error = (v: ReturnType<typeof validateSpots>) => (v.ok ? '' : v.error);
    expect(error(validateSpots(null))).toBe('Not an object');
    expect(error(validateSpots({ schemaVersion: 2 }))).toMatch(/schemaVersion/);
    expect(error(only({ cards: 'Ah Xx' }))).toMatch(/top-pair-value\): cards/);
    expect(error(only({ cards: 'Qs Qd' }))).toMatch(/same card/);
    expect(error(only({ position: 'MP' }))).toMatch(/no MP/);
    expect(error(only({ styles: { BB: 'robot' } }))).toMatch(/unknown style/);
    expect(error(only({ actions: ['BB call'] }))).toMatch(/not BB's turn|not possible/);
    expect(error(only({ actions: ['BTN raise 1'] }))).toMatch(/not possible/);
    expect(error(only({ actions: ['BTN raise 2.5', 'BB call'] }))).toMatch(/stop at your turn/);
    expect(error(only({ answer: ['call'] }))).toMatch(/not possible/);
    expect(error(only({ why: {} }))).toMatch(/English/);
    expect(error(validateSpots({ schemaVersion: 1, spots: [entries[0], entries[0]] }))).toMatch(
      /used twice/,
    );
  });
});

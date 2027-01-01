import { describe, expect, it } from 'vitest';
import { applyAction, createHand, playerView, seededRng } from '@pokermate/engine';
import { advise, DEFAULT_DATA, readOpponent, spotKey, outsAndDraws, type CoachData } from '../src';
import { b, BB, BTN, c, CO, f, k, pack, r, rng, UTG, viewAfter } from './helpers';

const styles = (style: string) => Object.fromEntries([0, 1, 2, 3, 4, 5].map((s) => [s, style]));

describe('virtual coach', () => {
  it('spot key from a table state: position, stack depth, action before hero', () => {
    expect(spotKey(viewAfter(UTG, []))).toMatchObject({
      heroPos: 'UTG',
      stackBb: 100,
      actionBefore: '',
    });
    expect(spotKey(viewAfter(BTN, [r(750), f, f]))).toMatchObject({
      heroPos: 'BTN',
      actionBefore: 'open:UTG',
    });
    expect(spotKey(viewAfter(BB, [f, f, r(750), f, f]))).toMatchObject({
      heroPos: 'BB',
      actionBefore: 'open:CO',
    });
    expect(spotKey(viewAfter(UTG, [r(750), f, f, r(2250), f, f]))).toMatchObject({
      heroPos: 'UTG',
      actionBefore: '3bet',
    });
    // Limped pots and 4-bets have no chart.
    expect(spotKey(viewAfter(CO, [c(300), f]))).toBeNull();
    expect(spotKey(viewAfter(BTN, [r(750), r(2250), f]))).toBeNull(); // open and 3-bet before the hero
  });

  it('preflop advice comes from the matching chart with action, frequency and chart name', () => {
    const aa = advise({
      view: viewAfter(UTG, [], { [UTG]: 'AsAh' }),
      styles: styles('tag'),
      pack,
      rng: rng(),
    })!;
    expect(aa).toMatchObject({ action: 'raise', amount: 750, play: { type: 'raise', to: 750 } });
    expect(aa.why).toMatchObject({
      source: 'chart',
      ruleId: 'chart',
      chart: { id: 'rfi-UTG', hand: 'AA', freqs: { raise: 1 } },
    });
    expect(aa.reason).toMatchObject({ key: 'chart', values: { chart: 'UTG open', pct: 100 } });
    const junk = advise({
      view: viewAfter(UTG, [], { [UTG]: '7c2d' }),
      styles: styles('tag'),
      pack,
      rng: rng(),
    })!;
    expect(junk).toMatchObject({ action: 'fold', why: { chart: { freqs: { fold: 1 } } } });
    // Facing an open, a 3-bet is sized 3x in position.
    const qq = advise({
      view: viewAfter(BTN, [r(750), f, f], { [BTN]: 'QsQh' }),
      styles: styles('tag'),
      pack,
      rng: rng(),
    })!;
    expect(qq).toMatchObject({
      action: 'raise',
      amount: 2250,
      why: { chart: { id: 'vs-UTG-BTN' } },
    });
    expect(qq.reason.key).toBe('chartVsRaise');
    // The big blind facing a button open calls with a playable hand instead of folding.
    const bb = advise({
      view: viewAfter(BB, [f, f, f, r(750), f], { [BB]: '9s8s' }),
      styles: styles('tag'),
      pack,
      rng: rng(),
    })!;
    expect(bb).toMatchObject({ action: 'call', amount: 450 });
  });

  it('no matching chart: advice says so and falls back to a simple rule, labelled', () => {
    const limp = (hole: string) =>
      advise({
        view: viewAfter(CO, [c(300), f], { [CO]: hole }),
        styles: styles('station'),
        pack,
        rng: rng(),
      })!;
    expect(limp('AsAh')).toMatchObject({
      action: 'raise',
      amount: 1500,
      why: { source: 'rule', ruleId: 'limpedPot' },
    });
    expect(limp('7c2d')).toMatchObject({ action: 'fold', reason: { key: 'limpedPot' } });
    // The big blind in a limped pot checks rather than folds.
    const bb = advise({
      view: viewAfter(BB, [c(300), f, f, f, c(150)], { [BB]: '7c2d' }),
      styles: styles('tag'),
      pack,
      rng: rng(),
    })!;
    expect(bb.action).toBe('check');
  });

  it('opponent range narrows after a raise and widens for a loose style', () => {
    const view = viewAfter(BB, [r(750), f, f, f, f, c(450), k, b(600)], { [BB]: 'AsKd' }, 'Qh7c2d');
    const tag = readOpponent(view, UTG, 'tag', DEFAULT_DATA);
    expect(tag.preflop).toBe('open');
    expect(tag.preflopWidth).toBeCloseTo(0.262);
    const before = readOpponent(
      viewAfter(BB, [r(750), f, f, f, f], { [BB]: 'AsKd' }),
      UTG,
      'tag',
      DEFAULT_DATA,
    );
    expect(tag.combos.length).toBeLessThan(before.combos.length); // the flop bet keeps the stronger part
    const maniac = readOpponent(view, UTG, 'maniac', DEFAULT_DATA);
    expect(maniac.combos.length).toBeGreaterThan(tag.combos.length);
    // Card removal: the hero's cards and the board are never in an opponent's range.
    expect(tag.combos.flat()).not.toContain('As');
    expect(tag.combos.flat()).not.toContain('Qh');
  });

  it('table style changes the read: the same raise from a Nit gives a tighter range than from a Maniac', () => {
    const view = viewAfter(BTN, [r(750), f, f], { [BTN]: 'AcJd' });
    const nit = readOpponent(view, UTG, 'nit', DEFAULT_DATA);
    const maniac = readOpponent(view, UTG, 'maniac', DEFAULT_DATA);
    expect(nit.preflopWidth).toBeLessThan(maniac.preflopWidth);
    // AJo folds to a normal UTG open, but calls a maniac's wide open.
    const vsNit = advise({ view, styles: { [UTG]: 'nit' }, pack, rng: rng() })!;
    const vsManiac = advise({ view, styles: { [UTG]: 'maniac' }, pack, rng: rng() })!;
    expect(vsNit.action).toBe('fold');
    expect(vsManiac).toMatchObject({
      action: 'call',
      why: { ruleId: 'looseOpener' },
      reason: { key: 'looseOpener', values: { style: 'maniac' } },
    });
    // After the flop, the same hand has more equity against the maniac.
    const flop = viewAfter(BB, [r(750), f, f, f, f, c(450), k, b(600)], { [BB]: 'AsJd' }, 'Jh7c2d');
    const eqNit = advise({ view: flop, styles: { [UTG]: 'nit' }, pack, rng: rng() })!.why.facts!
      .equity;
    const eqManiac = advise({ view: flop, styles: { [UTG]: 'maniac' }, pack, rng: rng() })!.why
      .facts!.equity;
    expect(eqManiac).toBeGreaterThan(eqNit);
  });

  it('a big preflop all-in: the coach reads a narrow shoving range by style and calls only with enough equity', () => {
    // UTG, HJ and CO (hero, AQo) limp; the button moves all-in for 130bb; the blinds and limpers fold.
    const allIn = { type: 'allIn' as const, to: 39_000 };
    const view = viewAfter(
      CO,
      [c(300), c(300), c(300), allIn, f, f, f, f],
      { [CO]: 'AhQd' },
      '',
      39_000,
    );
    const shove = readOpponent(view, BTN, 'regular', DEFAULT_DATA);
    expect(shove.preflop).toBe('shove');
    const open = readOpponent(
      viewAfter(CO, [r(750), f], { [CO]: 'AhQd' }),
      UTG,
      'regular',
      DEFAULT_DATA,
    );
    expect(shove.preflopWidth).toBeLessThan(open.preflopWidth / 3);
    const vsRegular = advise({ view, styles: { [BTN]: 'regular' }, pack, rng: rng() })!;
    expect(vsRegular).toMatchObject({ action: 'fold', why: { ruleId: 'allInCall' } });
    const values = vsRegular.reason.values as { equityPct: number; needPct: number };
    expect(values.needPct).toBe(49); // 38,700 to call for a 79,050 pot
    expect(values.equityPct).toBeLessThan(values.needPct);
    const vsNit = advise({ view, styles: { [BTN]: 'nit' }, pack, rng: rng() })!;
    expect(vsNit.action).toBe('fold');
    const vsManiac = advise({ view, styles: { [BTN]: 'maniac' }, pack, rng: rng() })!;
    expect(vsManiac).toMatchObject({ action: 'call', why: { ruleId: 'allInCall' } });
    // Aces call every style.
    const aces = viewAfter(
      CO,
      [c(300), c(300), c(300), allIn, f, f, f, f],
      { [CO]: 'AhAd' },
      '',
      39_000,
    );
    expect(advise({ view: aces, styles: { [BTN]: 'nit' }, pack, rng: rng() })!.action).toBe('call');
  });

  it('postflop facts: hand category, draws, outs, pot odds, SPR are correct for fixed spots', () => {
    expect(outsAndDraws(['Ah', 'Kh'], ['Qh', '7h', '2c'])).toEqual({
      outs: 15,
      flushDraw: true,
      straightDraw: null,
    });
    expect(outsAndDraws(['9s', '8s'], ['Tc', '7d', '2h'])).toEqual({
      outs: 14,
      flushDraw: false,
      straightDraw: 'openEnded',
    });
    expect(outsAndDraws(['9s', '8s'], ['Jc', '7d', '2h'])).toMatchObject({
      straightDraw: 'gutshot',
    });
    expect(outsAndDraws(['9s', '8s'], ['Jc', '7d', '2h', 'Kc', '4s']).outs).toBe(0);
    // A pair on the board is not an out: it gives everyone the same pair.
    expect(outsAndDraws(['Ah', 'Kd'], ['Qc', '7s', '2c']).outs).toBe(6);
    // Pairing the board is no help to a pocket pair (only the last two nines) or to top pair.
    expect(outsAndDraws(['9d', '9c'], ['Ah', 'Qs', '6d', '3c']).outs).toBe(2);
    expect(outsAndDraws(['Ah', 'Qd'], ['Qs', '8c', '3d']).outs).toBe(5);
    const view = viewAfter(BB, [r(750), f, f, f, f, c(450), k, b(600)], { [BB]: 'AhKh' }, 'Qh7h2c');
    const facts = advise({ view, styles: styles('tag'), pack, rng: rng() })!.why.facts!;
    expect(facts).toMatchObject({
      street: 'flop',
      category: 'highCard',
      outs: 15,
      flushDraw: true,
      toCall: 600,
      pot: 2250,
      opponents: 1,
    });
    expect(facts.potOdds).toBeCloseTo(600 / 2850, 6);
    // Effective stack: the smaller of the hero's 29,250 and the bettor's 28,650.
    expect(facts.spr).toBeCloseTo(28_650 / 2250, 6);
    expect(facts.equity).toBeGreaterThan(0.4);
  });

  it('postflop suggestion follows the rule file; editing the JSON changes the advice', () => {
    const view = viewAfter(BB, [r(750), f, f, f, f, c(450), k, b(600)], { [BB]: 'AhKh' }, 'Qh7h2c');
    const normal = advise({ view, styles: styles('tag'), pack, rng: rng() })!;
    expect(['call', 'raise']).toContain(normal.action);
    const edited: CoachData = structuredClone(DEFAULT_DATA);
    edited.postflop.rules.unshift({ id: 'foldNoOdds', when: { facingBet: true }, do: 'fold' });
    const changed = advise({ view, styles: styles('tag'), pack, rng: rng(), data: edited })!;
    expect(changed).toMatchObject({ action: 'fold', why: { ruleId: 'foldNoOdds' } });
    // With nothing to call, a strong made hand bets for value at the rule's size.
    const top = viewAfter(BB, [r(750), f, f, f, f, c(450)], { [BB]: 'QsQd' }, 'Qh7h2c');
    const bet = advise({ view: top, styles: styles('tag'), pack, rng: rng() })!;
    expect(bet).toMatchObject({ action: 'bet', why: { ruleId: 'valueBet' } });
    expect(bet.amount).toBe(Math.round(1650 * 0.66));
  });

  it('spots a pure bluff when a folding style checks to you, but not against a calling station', () => {
    // UTG opens, the big blind calls and checks a dry flop; UTG has five-high with no draw.
    const view = viewAfter(UTG, [r(750), f, f, f, f, c(450), k], { [UTG]: '5c4d' }, 'Kh9s2c');
    const vsNit = advise({ view, styles: styles('nit'), pack, rng: rng() })!;
    expect(vsNit).toMatchObject({ action: 'bet', why: { ruleId: 'bluff' } });
    expect(vsNit.amount).toBe(Math.round(1650 * 0.5));
    // A nit folds 55% of the time, 67% after checking: well over the 33% a half-pot bet needs.
    expect(vsNit.reason.values).toMatchObject({ foldPct: 67, needPct: 33 });
    const vsStation = advise({ view, styles: styles('station'), pack, rng: rng() })!;
    expect(vsStation.why.ruleId).not.toBe('bluff');
    // On the river, a missed draw against a checking nit is a bluff spot too.
    const river = viewAfter(
      UTG,
      [r(750), f, f, f, f, c(450), k, k, k, k, k],
      { [UTG]: '6h5h' },
      'Kh9s2c Jd 3s',
    );
    expect(advise({ view: river, styles: styles('nit'), pack, rng: rng() })!.why.ruleId).toBe(
      'bluff',
    );
    // Bluffs are for weak hands only: the rule's maxEquity keeps value hands on valueBet.
    const strong = viewAfter(UTG, [r(750), f, f, f, f, c(450), k], { [UTG]: 'KsKd' }, 'Kh9s2c');
    expect(advise({ view: strong, styles: styles('nit'), pack, rng: rng() })!.why.ruleId).toBe(
      'valueBet',
    );
    // Editing the fold rates in data/coach/reads.json changes the read.
    const edited: CoachData = structuredClone(DEFAULT_DATA);
    edited.reads.styles.nit!.foldToBet = 0.1;
    expect(
      advise({ view, styles: styles('nit'), pack, rng: rng(), data: edited })!.why.ruleId,
    ).not.toBe('bluff');
  });

  it("advice never uses another player's hidden cards (only the hero's PlayerView)", () => {
    const a = viewAfter(
      BB,
      [r(750), f, f, f, f, c(450), k, b(600)],
      { [BB]: 'AhKh', [UTG]: '2s2d' },
      'Qh7h2c',
    );
    const b2 = viewAfter(
      BB,
      [r(750), f, f, f, f, c(450), k, b(600)],
      { [BB]: 'AhKh', [UTG]: 'QsQd' },
      'Qh7h2c',
    );
    expect(a.players.find((p) => p.seat === UTG)!.holeCards).toBeNull();
    expect(advise({ view: a, styles: styles('tag'), pack, rng: rng() })).toEqual(
      advise({ view: b2, styles: styles('tag'), pack, rng: rng() }),
    );
  });

  it('every suggestion has "Reference only", a reason and a "Why?" rule id, and is a legal action', () => {
    const g = seededRng('0123456789abcdef0123456789abcdef');
    let checked = 0;
    for (let hand = 0; hand < 40; hand++) {
      let s = createHand(
        {
          tableSize: 6,
          buttonSeat: hand % 6,
          smallBlind: 150,
          bigBlind: 300,
          seats: Array.from({ length: 6 }, (_, seat) => ({
            seat,
            name: `p${seat}`,
            isHero: false,
            stack: 30_000,
          })),
        },
        { rng: g },
      );
      while (s.status === 'betting') {
        const seat = s.toAct!;
        const advice = advise({
          view: playerView(s, seat),
          styles: styles(['nit', 'tag', 'lag', 'station', 'maniac'][seat % 5]!),
          pack,
          rng: g,
        })!;
        expect(advice.referenceOnly).toBe(true);
        expect(advice.reason.key).toMatch(/^[a-zA-Z]+$/);
        expect(advice.why.ruleId).toBeTruthy();
        const next = applyAction(s, advice.play);
        expect(next.ok).toBe(true);
        checked++;
        if (!next.ok) break;
        s = next.state;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });
});

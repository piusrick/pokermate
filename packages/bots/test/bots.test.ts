import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  legalActions,
  parseCards,
  playerView,
  seededRng,
  type HandConfig,
  type HandState,
  type LegalActions,
} from '@pokermate/engine';
import {
  MAX_SAMPLES,
  PROFILE_IDS,
  applyDifficulty,
  createBot,
  getProfile,
  validateProfile,
} from '../src/index';
import { measurePreflop } from './simulate';

const dataDir = new URL('../../../data/bots/', import.meta.url);
const SEED = '9a8b7c6d5e4f30211203f4e5d6c7b8a9';

function sixMax(seed = SEED): HandState {
  const config: HandConfig = {
    tableSize: 6,
    buttonSeat: 0,
    seats: [0, 1, 2, 3, 4, 5].map((seat) => ({
      seat,
      name: `B${seat}`,
      isHero: false,
      stack: 10000,
    })),
  };
  return createHand(config, { seed });
}

function isLegal(action: Action, legal: LegalActions): boolean {
  switch (action.type) {
    case 'fold':
      return true;
    case 'check':
      return legal.canCheck;
    case 'call':
      return legal.call?.amount === action.amount;
    case 'bet':
      return !!legal.bet && action.amount >= legal.bet.min && action.amount <= legal.bet.max;
    case 'raise':
      return !!legal.raise && action.to >= legal.raise.min && action.to <= legal.raise.max;
    case 'allIn':
      return legal.allIn?.to === action.to;
  }
}

/** A heads-up flop spot where seat `bettor` bets the pot and `hero` must respond. */
function facingPotBet(heroHole: string, board: string): { state: HandState } {
  const config: HandConfig = {
    tableSize: 2,
    buttonSeat: 0,
    seats: [0, 1].map((seat) => ({ seat, name: `B${seat}`, isHero: false, stack: 10000 })),
  };
  // Seat 1 (big blind) acts first postflop and bets; seat 0 is the bot being tested.
  const order = parseCards(heroHole);
  const deckStart = [
    // deal order heads-up: seat 1 first, then seat 0
    'Kc',
    order[0]!,
    '7c',
    order[1]!,
    ...parseCards(board),
  ];
  const used = new Set(deckStart);
  const rest =
    'AsAhAdAcKsKhKdQsQhQdQcJsJhJdJcTsThTdTc9s9h9d9c8s8h8d8c7s7h7d6s6h6d6c5s5h5d5c4s4h4d4c3s3h3d3c2s2h2d2cKc7c'
      .match(/../g)!
      .filter((c) => !used.has(c as never));
  let state = createHand(config, { deck: [...deckStart, ...rest] as never });
  for (const a of [
    { type: 'call', amount: 50 },
    { type: 'check' },
    { type: 'bet', amount: 200 },
  ] as Action[]) {
    const r = applyAction(state, a);
    if (!r.ok) throw new Error(r.error.message);
    state = r.state;
  }
  return { state };
}

describe('bot profiles', () => {
  it('every profile JSON file in data/bots passes validation', () => {
    const files = readdirSync(dataDir).filter(
      (f) => f.endsWith('.json') && f !== 'preflop-order.json' && f !== 'human.json',
    );
    expect(files.sort()).toEqual(PROFILE_IDS.map((id) => `${id}.json`).sort());
    for (const f of files)
      expect(() =>
        validateProfile(JSON.parse(readFileSync(new URL(f, dataDir), 'utf8'))),
      ).not.toThrow();
    expect(() =>
      validateProfile({
        ...getProfile('tag'),
        postflop: { ...getProfile('tag').postflop, samples: 5000 },
      }),
    ).toThrow();
  });

  it("a bot's decision is always one of the legal actions", () => {
    const rng = seededRng(SEED);
    for (let h = 0; h < 300; h++) {
      const bots = PROFILE_IDS.map((id) => createBot(id));
      let state = sixMax(`${String(h).padStart(8, '0')}${SEED.slice(8)}`);
      while (state.status === 'betting') {
        const legal = legalActions(state)!;
        const action = bots[legal.seat]!.decide(playerView(state, legal.seat), legal, rng);
        expect(isLegal(action, legal)).toBe(true);
        const r = applyAction(state, action);
        expect(r.ok).toBe(true);
        if (r.ok) state = r.state;
      }
    }
  });

  it("a bot only receives a PlayerView; it never sees other players' hole cards", () => {
    const state = sixMax();
    const legal = legalActions(state)!;
    const view = playerView(state, legal.seat);
    expect(view.players.filter((p) => p.holeCards !== null).map((p) => p.seat)).toEqual([
      legal.seat,
    ]);
    const leaked = {
      ...view,
      players: view.players.map((p) => ({
        ...p,
        holeCards: state.players.find((x) => x.seat === p.seat)!.hole,
      })),
    };
    expect(() => createBot('tag').decide(leaked, legal, seededRng(SEED))).toThrow();
  });

  it('the same seed gives the same decisions', () => {
    const play = () => {
      const rng = seededRng(SEED);
      const bots = PROFILE_IDS.map((id) => createBot(id));
      let state = sixMax();
      const actions: Action[] = [];
      while (state.status === 'betting') {
        const legal = legalActions(state)!;
        const a = bots[legal.seat]!.decide(playerView(state, legal.seat), legal, rng);
        actions.push(a);
        const r = applyAction(state, a);
        if (!r.ok) throw new Error(r.error.message);
        state = r.state;
      }
      return actions;
    };
    expect(play()).toEqual(play());
  });

  it("over 20,000 simulated 6-max hands, each profile's VPIP and PFR land inside its target range", () => {
    for (const id of PROFILE_IDS) {
      const { vpip, pfr } = measurePreflop(id, 20_000, '1234abcd1234abcd1234abcd1234abcd');
      const t = getProfile(id).targets;
      expect.soft(vpip, `${id} VPIP`).toBeGreaterThanOrEqual(t.vpip[0]);
      expect.soft(vpip, `${id} VPIP`).toBeLessThanOrEqual(t.vpip[1]);
      expect.soft(pfr, `${id} PFR`).toBeGreaterThanOrEqual(t.pfr[0]);
      expect.soft(pfr, `${id} PFR`).toBeLessThanOrEqual(t.pfr[1]);
    }
  }, 120_000);

  it('Easy widens tendencies, Hard narrows them towards the regular', () => {
    const reg = measurePreflop('regular', 6000, 'aaaa1111bbbb2222cccc3333dddd4444');
    const gap = (d: 'easy' | 'medium' | 'hard') => {
      const s = measurePreflop('maniac', 6000, 'aaaa1111bbbb2222cccc3333dddd4444', d);
      return Math.abs(s.vpip - reg.vpip) + Math.abs(s.pfr - reg.pfr);
    };
    expect(gap('easy')).toBeGreaterThan(gap('medium'));
    expect(gap('hard')).toBeLessThan(gap('medium'));
    expect(applyDifficulty(getProfile('station'), 'hard').postflop.stickyPairs).toBe(false);
  }, 60_000);
});

describe('postflop tendencies', () => {
  it('calling station rarely folds a pair postflop; nit folds to aggression without a strong hand', () => {
    // Bottom pair (4s on a K-9-4 board) facing a pot-sized bet.
    const pair = facingPotBet('4h3d', 'Ks 9d 4c 2h 8s').state;
    const station = createBot('station');
    const legal = legalActions(pair)!;
    let calls = 0;
    for (let i = 0; i < 50; i++) {
      const a = station.decide(
        playerView(pair, 0),
        legal,
        seededRng(`${String(i).padStart(8, '0')}${SEED.slice(8)}`),
      );
      if (a.type !== 'fold') calls++;
    }
    expect(calls).toBeGreaterThanOrEqual(45);

    // Queen-high with no draw facing the same bet.
    const air = facingPotBet('Qh3d', 'Ks 9d 4c 2h 8s').state;
    const nit = createBot('nit');
    let folds = 0;
    for (let i = 0; i < 50; i++) {
      const a = nit.decide(
        playerView(air, 0),
        legalActions(air)!,
        seededRng(`${String(i).padStart(8, '0')}${SEED.slice(8)}`),
      );
      if (a.type === 'fold') folds++;
    }
    expect(folds).toBeGreaterThanOrEqual(45);
  });

  it('postflop equity sampling is capped at 2,000 samples', () => {
    expect(MAX_SAMPLES).toBe(2000);
    for (const id of PROFILE_IDS) expect(getProfile(id).postflop.samples).toBeLessThanOrEqual(2000);
  });

  it('a bot decision takes under 200 ms', () => {
    const { state } = facingPotBet('AhJd', 'Ks 9d 4c 2h 8s');
    const legal = legalActions(state)!;
    const bot = createBot('tag');
    bot.decide(playerView(state, 0), legal, seededRng(SEED)); // warm up
    let worst = 0;
    for (let i = 0; i < 20; i++) {
      const t = performance.now();
      bot.decide(playerView(state, 0), legal, seededRng(SEED));
      worst = Math.max(worst, performance.now() - t);
    }
    expect(worst).toBeLessThan(200);
  });

  it("bets and raises use the profile's preferred sizes, rounded to whole chips and within legal limits", () => {
    // Nuts on the river, checked to: a value bet of the profile's large size (75% of a 200 pot = 150).
    const config: HandConfig = {
      tableSize: 2,
      buttonSeat: 0,
      seats: [0, 1].map((seat) => ({ seat, name: `B${seat}`, isHero: false, stack: 10000 })),
    };
    const deck = parseCards('2c As 3d Ah Ks Kh Kd 7c 2s'); // seat 1 gets 2c 3d, seat 0 gets As Ah
    const used = new Set(deck);
    const rest =
      'QsQhQdQcJsJhJdJcTsThTdTc9s9h9d9c8s8h8d8c7s7h7d6s6h6d6c5s5h5d5c4s4h4d4c3s3h3c2h2dAdAcKc'
        .match(/../g)!
        .filter((c) => !used.has(c as never));
    let state = createHand(config, { deck: [...deck, ...rest] as never });
    for (const a of [
      { type: 'call', amount: 50 },
      { type: 'check' },
      { type: 'check' },
      { type: 'check' },
      { type: 'check' },
      { type: 'check' },
      { type: 'check' },
    ] as Action[]) {
      const r = applyAction(state, a);
      if (!r.ok) throw new Error(r.error.message);
      state = r.state;
    }
    expect(state.street).toBe('river');
    expect(state.toAct).toBe(0);
    const action = createBot('tag').decide(
      playerView(state, 0),
      legalActions(state)!,
      seededRng(SEED),
    );
    expect(action).toEqual({ type: 'bet', amount: 150 });
  });
});

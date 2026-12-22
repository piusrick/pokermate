import { describe, expect, it } from 'vitest';
import type { HandState } from '../src/index';
import { applyAction, createHand, handHistory, legalActions, seededRng } from '../src/index';
import { replaySteps, replayTo } from '../src/replay';

/** Play a random legal hand from a seed, keeping every state along the way. */
function randomHand(seed: string, players: number): HandState[] {
  const rng = seededRng(seed);
  let s = createHand(
    {
      tableSize: players,
      buttonSeat: players - 1,
      smallBlind: 150,
      bigBlind: 300,
      seats: Array.from({ length: players }, (_, seat) => ({
        seat,
        name: `p${seat}`,
        isHero: seat === 0,
        stack: 6_000 + seat * 3_000,
      })),
      meta: {
        id: `h-${seed}`,
        sessionId: 's',
        mode: 'bots',
        startedAt: '2026-12-20T00:00:00.000Z',
      },
    },
    { seed },
  );
  const states = [s];
  while (s.status === 'betting') {
    const l = legalActions(s)!;
    const pick = rng.nextUint32() % 10;
    const action =
      pick < 2 && l.toCall > 0
        ? ({ type: 'fold' } as const)
        : pick < 4 && l.raise
          ? ({ type: 'raise', to: l.raise.min } as const)
          : pick < 5 && l.bet
            ? ({ type: 'bet', amount: l.bet.min } as const)
            : pick < 6 && l.allIn
              ? ({ type: 'allIn', to: l.allIn.to } as const)
              : l.canCheck
                ? ({ type: 'check' } as const)
                : l.call
                  ? ({ type: 'call', amount: l.call.amount } as const)
                  : ({ type: 'allIn', to: l.allIn!.to } as const);
    const r = applyAction(s, action);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
    states.push(s);
  }
  return states;
}

describe('replay', () => {
  it('replaying N actions rebuilds exactly the state the game had at that point', () => {
    for (let i = 1; i <= 40; i++) {
      const seed = i.toString(16).padStart(32, '0');
      const states = randomHand(seed, 2 + (i % 9));
      const history = handHistory(states[states.length - 1]!);
      const replayed = replaySteps(history);
      expect(replayed).toHaveLength(states.length);
      replayed.forEach((s, n) => expect(s).toEqual(states[n]));
      expect(replayTo(history, 2)).toEqual(states[Math.min(2, states.length - 1)]);
    }
  });

  it('a hand without a seed (room hands) is rebuilt from its recorded cards', () => {
    const states = randomHand('00000000000000000000000000000abc', 6);
    const last = states[states.length - 1]!;
    const history = { ...handHistory(last), seed: '' };
    const final = replaySteps(history).at(-1)!;
    expect(final.board).toEqual(last.board);
    expect(final.players.map((p) => p.hole)).toEqual(last.players.map((p) => p.hole));
    expect(final.result).toEqual(last.result);
  });
});

describe('replaying a room player copy', () => {
  it('replays a hand whose other hole cards are unknown (own and shown cards only), action for action', () => {
    for (let i = 1; i <= 40; i++) {
      const states = randomHand(i.toString(16).padStart(32, 'c'), 6);
      const full = handHistory(states.at(-1)!);
      const shown = new Set(full.showdown?.shown ?? []);
      const holeCards = Object.fromEntries(
        Object.entries(full.holeCards).filter(([s]) => Number(s) === 0 || shown.has(Number(s))),
      );
      const copy = { ...full, seed: '', burns: [], holeCards };
      const replayed = replaySteps(copy);
      expect(replayed).toHaveLength(full.actions.length + 1);
      const last = replayed.at(-1)!;
      expect(last.status).toBe('complete');
      expect(last.board).toEqual(full.board);
      // Known cards are dealt where they were.
      for (const [s, cards] of Object.entries(holeCards))
        expect(last.players.find((p) => p.seat === Number(s))!.hole).toEqual(cards);
    }
  });
});

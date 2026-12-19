import fc from 'fast-check';
import { expect } from 'vitest';
import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  handHistory,
  legalActions,
  type HandConfig,
  type HandState,
} from '../src/index';

export const MAX_ACTIONS = 500;

export interface RandomHand {
  config: HandConfig;
  seed: string;
  choices: number[];
}

/** Random table size (2 to 10), button, stacks (some below one big blind) and action choices. */
export const randomHandArb: fc.Arbitrary<RandomHand> = fc
  .integer({ min: 2, max: 10 })
  .chain((n) =>
    fc.record({
      config: fc.record({
        tableSize: fc.constant(n),
        buttonSeat: fc.integer({ min: 0, max: n - 1 }),
        seats: fc
          .array(fc.oneof(fc.integer({ min: 1, max: 150 }), fc.integer({ min: 150, max: 40000 })), {
            minLength: n,
            maxLength: n,
          })
          .map((stacks) => stacks.map((stack, seat) => ({ seat, name: `P${seat}`, isHero: seat === 0, stack }))),
      }),
      seed: fc.stringMatching(/^[0-9a-f]{32}$/).filter((s) => !/^0+$/.test(s)),
      choices: fc.array(fc.nat(), { minLength: 50, maxLength: 50 }),
    }),
  );

/** Pick a legal action from the choice numbers. */
export function chooseAction(state: HandState, pick: number, size: number): Action {
  const legal = legalActions(state)!;
  const options: Action[] = [{ type: 'fold' }];
  if (legal.canCheck) options.push({ type: 'check' });
  if (legal.call) options.push({ type: 'call', amount: legal.call.amount });
  if (legal.bet) {
    const span = legal.bet.max - legal.bet.min;
    options.push({ type: 'bet', amount: legal.bet.min + (size % (span + 1)) });
  }
  if (legal.raise) {
    const span = legal.raise.max - legal.raise.min;
    options.push({ type: 'raise', to: legal.raise.min + (size % (span + 1)) });
  }
  if (legal.allIn) options.push({ type: 'allIn', to: legal.allIn.to });
  // Make folding rarer so more hands reach later streets.
  const weighted = options.length > 1 && pick % 4 !== 0 ? options.slice(1) : options;
  return weighted[pick % weighted.length]!;
}

/** Actions that are never legal in the current state. */
export function illegalAction(state: HandState, pick: number): { action: Action; seat?: number } {
  const legal = legalActions(state)!;
  const me = state.players.find((p) => p.seat === legal.seat)!;
  const candidates: { action: Action; seat?: number }[] = [
    { action: { type: 'raise', to: me.committed + me.stack + 1 } },
    { action: { type: 'bet', amount: 0.5 } },
    { action: { type: 'call', amount: -1 } },
  ];
  if (!legal.canCheck) candidates.push({ action: { type: 'check' } });
  const other = state.players.find((p) => p.seat !== legal.seat);
  if (other) candidates.push({ action: { type: 'fold' }, seat: other.seat });
  if (legal.raise) candidates.push({ action: { type: 'raise', to: legal.raise.min - 1 } });
  return candidates[pick % candidates.length]!;
}

/** Play one random hand and check every invariant from docs/SPEC.md (Testing, part 3). */
export function checkRandomHand({ config, seed, choices }: RandomHand): void {
  const start = config.seats.reduce((sum, s) => sum + s.stack, 0);
  let state = createHand(config, { seed });
  const taken: Action[] = [];
  let steps = 0;
  while (state.status === 'betting') {
    steps++;
    if (steps > MAX_ACTIONS) throw new Error('hand did not end');
    const pick = choices[steps % choices.length]!;
    const size = choices[(steps * 7) % choices.length]!;

    // A random illegal action is rejected and leaves the state unchanged.
    if (pick % 5 === 0) {
      const snapshot = structuredClone(state);
      const bad = illegalAction(state, size);
      expect(applyAction(state, bad.action, bad.seat).ok).toBe(false);
      expect(state).toEqual(snapshot);
    }

    const action = chooseAction(state, pick, size);
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`legal action rejected: ${JSON.stringify(action)} ${result.error.message}`);
    state = result.state;
    taken.push(action);

    // Invariants after every action.
    let chips = 0;
    let pot = 0;
    for (const p of state.players) {
      expect(p.stack).toBeGreaterThanOrEqual(0);
      chips += p.stack + p.total;
      pot += p.total;
    }
    expect(chips).toBe(start);
    const last = state.actions[state.actions.length - 1]!;
    expect(last.potAfter).toBe(pot);
  }

  const result = state.result!;
  const final = Object.values(result.finalStacks);
  expect(final.reduce((a, b) => a + b, 0)).toBe(start);
  for (const f of final) expect(f).toBeGreaterThanOrEqual(0);
  const potTotal = result.pots.reduce((a, p) => a + p.amount, 0);
  const contributions = state.players.reduce((a, p) => a + p.total, 0);
  expect(potTotal + (result.returned?.amount ?? 0)).toBe(contributions);
  const history = handHistory(state);
  expect(Object.values(history.netResult).reduce((a, b) => a + b, 0)).toBe(0);

  // Replaying the stored seed and actions gives the identical result and history.
  let replay = createHand(config, { seed: history.seed });
  for (const a of history.actions) {
    const r = applyAction(replay, a.action, a.seat);
    if (!r.ok) throw new Error('replay failed');
    replay = r.state;
  }
  expect(replay).toEqual(state);
  expect(handHistory(replay)).toEqual(history);
}

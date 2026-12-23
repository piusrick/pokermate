import type { Card, HandHistory } from '@pokermate/shared';
import { createDeck } from './cards';
import { applyAction, chooseRuns, createHand } from './hand';
import type { DeckSource, HandConfig, HandState } from './types';

function configOf(h: HandHistory): HandConfig {
  return {
    tableSize: h.tableSize,
    buttonSeat: h.buttonSeat,
    seats: h.seats.map((s) => ({ ...s })),
    smallBlind: h.smallBlind,
    bigBlind: h.bigBlind,
    burns: h.burns.length > 0,
    posts: h.posts.filter((p) => p.kind === 'post').map((p) => p.seat),
    ...(h.boards ? { runChoice: true } : {}),
    meta: { id: h.id, sessionId: h.sessionId, mode: h.mode, startedAt: h.startedAt },
  };
}

/**
 * The deck that deals exactly the recorded cards: hole cards two rounds clockwise from the
 * seat left of the button, then (burn,) flop, (burn,) turn, (burn,) river, then the new cards of
 * a second and third run. Unused cards follow.
 * A room player's copy of a hand lacks other players' unshown cards; those seats get unused
 * stand-in cards, which only matter for a showdown result the replayer takes from the record.
 */
function recordedDeck(h: HandHistory): Card[] {
  const n = h.tableSize;
  const order = h.seats
    .map((s) => s.seat)
    .sort((a, b) => ((a - h.buttonSeat - 1 + n) % n) - ((b - h.buttonSeat - 1 + n) % n));
  const known = new Set<Card>([
    ...Object.values(h.holeCards).flat(),
    ...(h.boards ?? [h.board]).flat(),
    ...h.burns,
  ]);
  const spare = createDeck().filter((c) => !known.has(c));
  const deck: Card[] = [];
  for (let round = 0; round < 2; round++)
    for (const seat of order) deck.push(h.holeCards[seat]?.[round] ?? spare.shift()!);
  const burns = [...h.burns];
  const runs = h.boards ?? [h.board];
  // Cards out before the choice are on every board; a later run deals only the cards after them.
  const shared = h.board.filter((c) => runs.every((b) => b.includes(c))).length;
  runs.forEach((board, run) => {
    for (const [from, to] of [
      [0, 3],
      [3, 4],
      [4, 5],
    ] as const) {
      if (run > 0 && from < shared) continue;
      const burn = burns.shift();
      if (burn) deck.push(burn);
      deck.push(...board.slice(from, to));
    }
  });
  const used = new Set(deck);
  return [...deck, ...createDeck().filter((c) => !used.has(c))];
}

function sourceOf(h: HandHistory): DeckSource {
  return h.seed ? { seed: h.seed } : { deck: recordedDeck(h) };
}

/** Every state of a stored hand: before any action, then after each action in turn. */
export function replaySteps(h: HandHistory): HandState[] {
  let s = createHand(configOf(h), sourceOf(h));
  const states = [s];
  for (const a of h.actions) {
    const r = applyAction(s, a.action, a.seat);
    if (!r.ok) throw new Error(`Cannot replay action ${a.seq}: ${r.error.message}`);
    s = r.state;
    states.push(s);
  }
  // Run more than once: the last action leads straight to the boards, as in every other all-in.
  if (h.boards && s.status === 'choosing') {
    const r = chooseRuns(s, h.boards.length);
    if (!r.ok) throw new Error(`Cannot replay the runs: ${r.error.message}`);
    states[states.length - 1] = r.state;
  }
  return states;
}

/** The state after the first `steps` actions (clamped to the hand's length). */
export function replayTo(h: HandHistory, steps: number): HandState {
  const states = replaySteps(h);
  return states[Math.max(0, Math.min(steps, states.length - 1))]!;
}

/** The config and deck to start a new practice hand with the same cards ("Play from here"). */
export function replaySource(h: HandHistory): { config: HandConfig; source: DeckSource } {
  return { config: configOf(h), source: sourceOf(h) };
}

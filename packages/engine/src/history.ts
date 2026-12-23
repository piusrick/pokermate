import type { Card, HandHistory } from '@pokermate/shared';
import { ENGINE_VERSION, type HandState } from './types';

/** The full hand history for a finished hand (all hole cards included). */
export function handHistory(state: HandState): HandHistory {
  if (state.status !== 'complete' || !state.result) throw new Error('The hand is not finished');
  const { meta } = state.config;
  const holeCards: Record<number, [Card, Card]> = {};
  for (const p of state.players) holeCards[p.seat] = [p.hole[0], p.hole[1]];
  return {
    schemaVersion: 1,
    id: meta.id,
    sessionId: meta.sessionId,
    mode: meta.mode,
    startedAt: meta.startedAt,
    engineVersion: ENGINE_VERSION,
    seed: state.seed,
    tableSize: state.config.tableSize,
    bigBlind: state.bigBlind,
    smallBlind: state.smallBlind,
    buttonSeat: state.buttonSeat,
    seats: state.config.seats.map((s) => ({ ...s })),
    posts: state.posts.map((p) => ({ ...p })),
    holeCards,
    board: [...state.board],
    ...(state.result.boards ? { boards: state.result.boards.map((b) => [...b]) } : {}),
    burns: [...state.burns],
    actions: state.actions.map((a) => ({ ...a })),
    pots: state.result.pots.map((p) => ({
      ...p,
      eligibleSeats: [...p.eligibleSeats],
      winners: [...p.winners],
    })),
    returned: state.result.returned,
    showdown: state.result.showdown,
    netResult: { ...state.result.netResult },
    tags: [],
    notes: '',
    flagged: false,
  };
}
